// In-app notifications (FR-LIVE-03). Other services call notify...() after
// their change has been saved; a notification that fails to save is logged and
// never undoes or fails the action that caused it. Each new notification is
// pushed on user:{id} so the bell updates at once.
const { NotFoundError } = require('../errors');
const { NO_LIVE } = require('../live/LiveUpdateHub');

class NotificationService {
  #notifications;
  #live;
  #log;

  constructor({ notificationRepository, liveHub = NO_LIVE, log = console }) {
    this.#notifications = notificationRepository;
    this.#live = liveHub;
    this.#log = log;
  }

  // ---- the bell -----------------------------------------------------------------------

  async list(user) {
    const [notifications, unread] = await Promise.all([this.#notifications.latestFor(user.getId()), this.#notifications.unreadCount(user.getId())]);
    return { notifications, unread };
  }

  async markRead(user, notificationId) {
    if (!(await this.#notifications.markRead(user.getId(), notificationId))) throw new NotFoundError('Notification not found.');
    return this.#afterRead(user);
  }

  async markAllRead(user) {
    await this.#notifications.markAllRead(user.getId());
    return this.#afterRead(user);
  }

  // ---- sending ------------------------------------------------------------------------

  async notifyUsers(userIds, note) {
    const unique = [...new Set(userIds.filter((id) => Number.isInteger(id)))];
    try {
      const sent = await this.#notifications.addMany(unique, note);
      for (const id of sent) this.#live.publish(`user:${id}`, 'notification', { kind: note.kind });
      return sent.length;
    } catch (err) {
      this.#log.error(`[notifications] could not send "${note.kind}":`, err.message);
      return 0;
    }
  }

  async notifyRegistration(registrationId, note) {
    return this.notifyUsers(await this.#safe(() => this.#notifications.registrationMembers(registrationId)), note);
  }

  async notifyEventParticipants(eventId, note) {
    return this.notifyUsers(await this.#safe(() => this.#notifications.confirmedParticipants(eventId)), note);
  }

  // FR-ACC-03: the Admins run the hostel, so they hear about wait-listed requests.
  async notifyAdmins(note) {
    return this.notifyUsers(await this.#safe(() => this.#notifications.activeAdmins()), note);
  }

  async confirmedParticipants(eventId) {
    return this.#safe(() => this.#notifications.confirmedParticipants(eventId));
  }

  async #afterRead(user) {
    const result = await this.list(user);
    this.#live.publish(`user:${user.getId()}`, 'notification', { read: true });
    return result;
  }

  async #safe(load) {
    try {
      return await load();
    } catch (err) {
      this.#log.error('[notifications] could not find recipients:', err.message);
      return [];
    }
  }
}

// Used where no notifier is wired (unit tests with fakes).
NotificationService.NONE = Object.freeze({
  confirmedParticipants: async () => [],
  notifyUsers: async () => 0,
  notifyRegistration: async () => 0,
  notifyEventParticipants: async () => 0,
});

module.exports = NotificationService;
