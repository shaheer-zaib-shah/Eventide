// Participant registration (SRS 3.3, UC-05): create, cancel and expire
// registrations, and list them for participants and organizers.
const { NO_LIVE } = require('../live/LiveUpdateHub');
const NotificationService = require('./NotificationService');
const RegistrationFactory = require('../models/registrations/RegistrationFactory');
const Registration = require('../models/registrations/Registration');
const TimeSlot = require('../models/events/TimeSlot');
const P = require('../models/users/permissions');
const { NotFoundError, ForbiddenError, ValidationError } = require('../errors');

const DEFAULT_HOLD_HOURS = 48;
const HOUR_MS = 60 * 60 * 1000;

// CSV cell: quoted, and a leading = + - @ is neutralised so a spreadsheet
// never runs a name as a formula (CSV injection).
function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

class RegistrationService {
  #registrations;
  #events;
  #users;
  #settings;

  #live;
  #notify;

  constructor({ registrationRepository, eventRepository, userRepository, settingsRepository, liveHub = NO_LIVE, notificationService = NotificationService.NONE }) {
    this.#live = liveHub;
    this.#notify = notificationService;
    this.#registrations = registrationRepository;
    this.#events = eventRepository;
    this.#users = userRepository;
    this.#settings = settingsRepository;
  }

  /**
   * FR-REG-01..05, FR-REG-09. Returns { registration, warning }.
   * @param {import('../models/users/User')} participant the person registering (the leader for teams)
   * @param {{ teamName?: string, memberEmails?: string[] }} data
   */
  async register(participant, eventId, { teamName, memberEmails = [] } = {}) {
    if (!participant.can(P.REGISTRATION_CREATE)) throw new ForbiddenError('Only participants can register for events.');
    await this.expireHolds(); // a hold that just ended frees its seat first

    const event = await this.#events.findById(eventId);
    if (!event || !event.isPublic()) throw new NotFoundError('Event not found.');
    if (event.type === 'team' && !teamName) {
      throw new ValidationError('teamName: is required for a team event', { field: 'teamName' });
    }

    const leader = { id: participant.getId(), fullName: participant.getFullName(), email: participant.getEmail() };
    const members = event.type === 'team' ? await this.#membersFrom(memberEmails, leader) : [];
    const registration = RegistrationFactory.create({ event, leader, teamName: teamName ?? null, members });
    const free = event.toSummaryJSON().fee === 0;
    const holdHours = (await this.#settings.getCurrent())?.seatHoldHours ?? DEFAULT_HOLD_HOURS;

    const registrationId = await this.#registrations.withTransaction(async (client) => {
      await this.#registrations.lockEvent(event.id, client);
      const seats = await this.#registrations.seatsOf(event.id, client);
      const existing = {
        entriesLeft: seats.entriesLeft,
        activeMembers: await this.#registrations.activeMembers(event.id, registration.memberIds(), client),
        teamNameTaken: registration.kind() === 'team' ? await this.#registrations.teamNameTaken(event.id, teamName, client) : false,
      };
      registration.validate(event, existing);
      // A free event needs no payment, so its registration is confirmed at once.
      return this.#registrations.create(
        registration,
        free
          ? { status: Registration.STATUS.CONFIRMED, holdExpiresAt: null }
          : { status: Registration.STATUS.PENDING_PAYMENT, holdExpiresAt: new Date(Date.now() + holdHours * HOUR_MS) },
        client
      );
    });

    this.#live.publish(`event:${event.id}`, 'seats', { eventId: event.id }); // FR-LIVE-02
    if (free) {
      await this.#notify.notifyRegistration(registrationId, {
        kind: 'registration_confirmed',
        title: 'Registration confirmed',
        body: `You are confirmed for ${event.title}. The event chat is open.`,
        link: '/participant/registrations',
      });
    }
    const saved = await this.#registrations.findById(registrationId);
    const warning = await this.#overlapWarning(event.id, registration.memberIds(), leader.id);
    return { registration: saved, warning };
  }

  // FR-REG-07: the participant (or team leader) cancels before the event starts.
  async cancel(user, registrationId) {
    const registration = await this.#registrations.findById(registrationId);
    if (!registration || !registration.hasMember(user.getId())) throw new NotFoundError('Registration not found.');
    if (!registration.canBeCancelledBy(user)) throw new ForbiddenError('Only the team leader can cancel this registration.');
    registration.assertCancellable();
    const wasConfirmed = registration.status === Registration.STATUS.CONFIRMED;
    await this.#registrations.cancel(registrationId);
    this.#live.publish(`event:${registration.eventId}`, 'seats', { eventId: registration.eventId }); // FR-LIVE-02
    // FR-REG-07: the trigger fn_registration_active_sync marks the verified
    // payment of a cancelled registration REFUND_PENDING (040_payments.sql).
    return { registration: await this.#registrations.findById(registrationId), refundDue: wasConfirmed && registration.event.fee > 0 };
  }

  // FR-REG-07: the participant's own registrations, each marked when a payment
  // for it is waiting for review, so pages offer "Pay now" only when nothing was sent.
  async listMine(user) {
    const registrations = await this.#registrations.listForUser(user.getId());
    const underReview = await this.#registrations.withPaymentUnderReview(registrations.map((r) => r.id));
    return registrations.map((registration) => ({ registration, paymentUnderReview: underReview.has(registration.id) }));
  }

  // FR-REG-08: the organizer of the event, or the Admin.
  async listForEvent(user, eventId, { status = null } = {}) {
    const event = await this.#manageableEvent(user, eventId);
    const registrations = await this.#registrations.listForEvent(eventId, { status });
    return { event, registrations };
  }

  // FR-REG-08: one CSV row per registration.
  async exportCsv(user, eventId) {
    const { event, registrations } = await this.listForEvent(user, eventId);
    const header = ['Registration', 'Status', 'Team', 'Leader / participant', 'Leader e-mail', 'Members', 'Universities', 'People', 'Registered at', 'Hold ends at'];
    const lines = registrations.map((r) => {
      const json = r.toJSON();
      const leader = json.members.find((m) => m.isLeader) ?? json.members[0];
      return [
        json.id,
        json.status,
        json.team?.name ?? '',
        leader?.fullName,
        leader?.email,
        json.members.map((m) => `${m.fullName} <${m.email}>`).join('; '),
        [...new Set(json.members.map((m) => m.university).filter(Boolean))].join('; '),
        json.seatCount,
        new Date(json.createdAt).toISOString(),
        json.holdExpiresAt ? new Date(json.holdExpiresAt).toISOString() : '',
      ]
        .map(csvCell)
        .join(',');
    });
    const fileName = `${event.title.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'event'}-registrations.csv`;
    return { fileName, csv: [header.map(csvCell).join(','), ...lines].join('\r\n') + '\r\n' };
  }

  // FR-REG-06: run every few minutes by HoldExpiryJob.
  // Members of each expired registration are told, and the freed seats pushed.
  async expireHolds() {
    const expired = await this.#registrations.expireHolds();
    for (const e of expired) {
      this.#live.publish(`event:${e.eventId}`, 'seats', { eventId: e.eventId });
      for (const registrationId of e.registrationIds) {
        await this.#notify.notifyRegistration(registrationId, {
          kind: 'registration_expired',
          title: 'Registration expired',
          body: `The seat hold for ${e.eventTitle} ended before payment. Register again if seats are left.`,
          link: `/events/${e.eventId}`,
        });
      }
    }
    return expired;
  }

  // ---- helpers ----------------------------------------------------------------------

  // Team members by e-mail: each must be an active Participant account (UC-05 3d).
  async #membersFrom(memberEmails, leader) {
    const emails = memberEmails.map((e) => e.trim().toLowerCase());
    const seen = new Set();
    for (const email of emails) {
      if (email === leader.email.toLowerCase()) {
        throw new ValidationError('memberEmails: do not list your own e-mail; you are added as the team leader', { field: 'memberEmails' });
      }
      if (seen.has(email)) throw new ValidationError(`memberEmails: ${email} is listed twice`, { field: 'memberEmails' });
      seen.add(email);
    }
    const users = await this.#users.findByEmails(emails);
    const byEmail = new Map(users.map((u) => [u.getEmail().toLowerCase(), u]));
    return emails.map((email) => {
      const user = byEmail.get(email);
      if (!user || user.getRole() !== 'participant') {
        throw new ValidationError(`memberEmails: no participant account uses ${email}. Ask them to sign up first.`, {
          field: 'memberEmails',
          email,
        });
      }
      if (!user.isActive()) {
        throw new ValidationError(`memberEmails: the account ${email} is deactivated`, { field: 'memberEmails', email });
      }
      return { id: user.getId(), fullName: user.getFullName(), email: user.getEmail() };
    });
  }

  async #overlapWarning(eventId, userIds, leaderId) {
    const clashes = await this.#registrations.confirmedOverlaps(eventId, userIds);
    if (!clashes.length) return null;
    const parts = clashes.map((c) => {
      const who = c.user_id === leaderId ? 'You have' : `${c.full_name} has`;
      return `${who} ${c.title} at ${new TimeSlot(c.starts_at, c.ends_at).describe()}`;
    });
    return `Registered, but the rounds overlap other events: ${parts.join('; ')}.`;
  }

  async #manageableEvent(user, eventId) {
    const event = await this.#events.findById(eventId);
    if (!event) throw new NotFoundError('Event not found.');
    if (!(event.isOwnedBy(user) || user.can(P.EVENT_MANAGE_ANY))) {
      throw new ForbiddenError('You can only see registrations of your own events.');
    }
    return event;
  }
}

module.exports = RegistrationService;
