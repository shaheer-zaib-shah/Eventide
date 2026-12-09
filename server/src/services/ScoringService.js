// Judge and Evaluation (SRS 3.5, UC-08, UC-09, UC-10). Organizers assign
// judges to rounds; judges score confirmed entries; the leaderboard is the
// average of the judges' weighted totals; publishing locks a round and, for
// the final round, records the winners.
const { NO_LIVE } = require('../live/LiveUpdateHub');
const NotificationService = require('./NotificationService');
const ScoreSheet = require('../models/judging/ScoreSheet');
const Leaderboard = require('../models/judging/Leaderboard');
const Event = require('../models/events/Event');
const P = require('../models/users/permissions');
const { NotFoundError, ForbiddenError, ConflictError, RuleViolationError } = require('../errors');

const SCORING_STATUSES = new Set([Event.STATUS.ONGOING]);
const PUBLISH_STATUSES = new Set([Event.STATUS.ONGOING, Event.STATUS.COMPLETED]);
const ASSIGN_STATUSES = new Set([Event.STATUS.DRAFT, Event.STATUS.PUBLISHED, Event.STATUS.ONGOING]);

// How an entry is named on score sheets and leaderboards.
function entryOf(registration) {
  const json = registration.toJSON();
  const team = json.kind === 'team';
  return {
    registrationId: json.id,
    kind: json.kind,
    name: team ? json.team.name : json.members[0]?.fullName ?? 'Participant',
    members: json.members.length,
  };
}

class ScoringService {
  #judging;
  #events;
  #registrations;

  #live;
  #notify;

  constructor({ judgingRepository, eventRepository, registrationRepository, liveHub = NO_LIVE, notificationService = NotificationService.NONE }) {
    this.#live = liveHub;
    this.#notify = notificationService;
    this.#judging = judgingRepository;
    this.#events = eventRepository;
    this.#registrations = registrationRepository;
  }

  // ---- organizer: judges and assignments (FR-JDG-01) ---------------------------------

  async listJudges(user) {
    if (!user.can(P.JUDGE_ASSIGN)) throw new ForbiddenError('Only organizers assign judges.');
    return this.#judging.judges();
  }

  // An event's rounds with their judges and scoring progress.
  async eventJudging(user, eventId) {
    const event = await this.#managedEvent(user, eventId);
    const assignments = await this.#judging.assignmentsForEvent(event.id);
    const entries = (await this.#registrations.listForEvent(event.id, { status: 'confirmed' })).length;
    const rounds = [];
    for (const round of event.rounds) {
      const totals = await this.#judging.judgeTotals(round.id);
      const scoredEntries = new Set(totals.map((t) => t.registrationId)).size;
      rounds.push({ round, judges: assignments.get(round.id) ?? [], entries, scoredEntries });
    }
    return { event, rounds };
  }

  async assignJudge(user, roundId, judgeId) {
    const { event, round } = await this.#managedRound(user, roundId);
    if (!ASSIGN_STATUSES.has(event.status)) throw new RuleViolationError(`Judges cannot be assigned to a ${event.status} event.`);
    if (round.resultsPublished) throw new RuleViolationError('Results of this round are published; its judges are fixed.');
    const judge = await this.#judging.findJudge(judgeId);
    if (!judge || judge.role !== 'judge') throw new RuleViolationError('Only Judge accounts can be assigned to a round.', { field: 'judgeId' });
    if (!judge.isActive) throw new RuleViolationError('This judge account is deactivated.', { field: 'judgeId' });
    if (await this.#judging.findAssignment(round.id, judgeId)) throw new ConflictError('This judge is already assigned to the round.', { field: 'judgeId' });
    await this.#judging.assign(round.id, judgeId, user.getId());
    return this.eventJudging(user, event.id);
  }

  async removeJudge(user, roundId, judgeId) {
    const { event, round } = await this.#managedRound(user, roundId);
    if (round.resultsPublished) throw new RuleViolationError('Results of this round are published; its judges are fixed.');
    const assignment = await this.#judging.findAssignment(round.id, judgeId);
    if (!assignment) throw new NotFoundError('This judge is not assigned to the round.');
    if (assignment.sheets > 0) throw new ConflictError('This judge has already scored entries and cannot be removed.');
    await this.#judging.unassign(assignment.id);
    return this.eventJudging(user, event.id);
  }

  // ---- judge: scoring (FR-JDG-02, FR-JDG-03, UC-08) ---------------------------------------

  async myRounds(judge) {
    this.#assertJudge(judge);
    return this.#judging.roundsForJudge(judge.getId());
  }

  // The score sheet screen: criteria, the confirmed entries and this judge's marks.
  async sheet(judge, roundId) {
    const { event, round, assignment } = await this.#assignedRound(judge, roundId);
    const registrations = await this.#registrations.listForEvent(event.id, { status: 'confirmed' });
    const mine = await this.#judging.sheetsOf(assignment.id);
    const entries = registrations.map((r) => ({ ...entryOf(r), sheet: mine.get(r.id) ?? null }));
    return { event, round, entries, canScore: this.#scoringProblem(event, round) === null, notice: this.#scoringProblem(event, round) };
  }

  async saveScores(judge, roundId, registrationId, { marks, feedback = '' }) {
    const { event, round, assignment } = await this.#assignedRound(judge, roundId);
    const problem = this.#scoringProblem(event, round);
    if (problem) throw new RuleViolationError(problem);
    const registration = await this.#registrations.findById(registrationId);
    if (!registration || registration.eventId !== event.id) throw new NotFoundError('That entry is not in this event.');
    if (registration.status !== 'confirmed') throw new RuleViolationError('Only confirmed entries can be scored.');

    const sheet = new ScoreSheet({ criteria: round.criteria, marks, feedback });
    await this.#judging.withTransaction(async (client) => {
      const locked = await this.#judging.lockRound(round.id, client);
      if (locked.resultsPublished) throw new RuleViolationError('Results of this round are published; scores are locked.');
      await this.#judging.saveSheet(assignment.id, registration.id, sheet, client);
    });
    this.#live.publish(`leaderboard:${round.id}`, 'leaderboard', { roundId: round.id }); // FR-LIVE-01
    return { registrationId: registration.id, total: sheet.total(), leaderboard: await this.#leaderboardOf(event, round) };
  }

  // ---- leaderboards (FR-JDG-04, UC-09) -----------------------------------------------------

  // Before publishing only the organizer, admins and the round's judges see it.
  async leaderboard(viewer, roundId) {
    const { event, round } = await this.#round(roundId);
    if (!event.isPublic() && !(viewer && this.#canManage(viewer, event))) throw new NotFoundError('Round not found.');
    if (!round.resultsPublished && !(await this.#isStaffOf(viewer, event, round))) {
      throw new ForbiddenError('Results of this round are not published yet.');
    }
    return { event, round, leaderboard: await this.#leaderboardOf(event, round) };
  }

  // The rounds this viewer may open on the Leaderboards page, grouped by event.
  async leaderboards(viewer) {
    const rounds = await this.#judging.visibleRounds();
    const judged = viewer?.getRole() === 'judge' ? await this.#judging.assignedRoundIds(viewer.getId()) : new Set();
    const anyEvent = viewer?.can(P.EVENT_MANAGE_ANY) ?? false;
    const events = new Map();
    for (const r of rounds) {
      const staff = anyEvent || (viewer && r.event.organizerId === viewer.getId()) || judged.has(r.id);
      if (!r.resultsPublished && !staff) continue;
      if (!events.has(r.event.id)) events.set(r.event.id, { id: r.event.id, title: r.event.title, status: r.event.status, startsAt: r.event.startsAt, rounds: [] });
      events.get(r.event.id).rounds.push({ id: r.id, name: r.name, order: r.order, resultsPublished: r.resultsPublished });
    }
    return [...events.values()];
  }

  // ---- publishing (FR-JDG-05, UC-10) ----------------------------------------------------------

  async publish(user, roundId) {
    if (!user.can(P.RESULTS_PUBLISH)) throw new ForbiddenError('Only organizers publish results.');
    const { event, round } = await this.#managedRound(user, roundId);
    if (round.resultsPublished) throw new ConflictError('Results of this round are already published.');
    if (!PUBLISH_STATUSES.has(event.status)) throw new RuleViolationError('Results can be published once the event is ongoing.');
    const leaderboard = await this.#leaderboardOf(event, round);
    if (leaderboard.rankedCount() === 0) throw new RuleViolationError('No entry has been scored in this round yet.');

    const final = Math.max(...event.rounds.map((r) => r.order)) === round.order;
    await this.#judging.withTransaction(async (client) => {
      const locked = await this.#judging.lockRound(round.id, client);
      if (locked.resultsPublished) throw new ConflictError('Results of this round are already published.');
      await this.#judging.markPublished(round.id, client);
      if (final) await this.#judging.saveWinners(event.id, leaderboard.winners(), client);
    });
    this.#live.publish(`leaderboard:${round.id}`, 'leaderboard', { roundId: round.id, published: true });
    this.#live.publish(`event:${event.id}`, 'status', { eventId: event.id });
    await this.#notify.notifyEventParticipants(event.id, {
      kind: 'results_published',
      title: `Results published: ${event.title}`,
      body: final ? `${round.name} is the final round, so the winners are announced.` : `${round.name} results are out.`,
      link: `/leaderboards?round=${round.id}`,
    });
    return { event: await this.#events.findById(event.id), roundId: round.id, leaderboard, winners: final ? await this.#judging.winners(event.id) : [] };
  }

  async winners(eventId, viewer = null) {
    const event = await this.#events.findById(eventId);
    if (!event || (!event.isPublic() && !(viewer && this.#canManage(viewer, event)))) throw new NotFoundError('Event not found.');
    return this.#judging.winners(event.id);
  }

  // ---- participant: own results (FR-JDG-06) ----------------------------------------------------

  async results(user, registrationId) {
    const registration = await this.#registrations.findById(registrationId);
    if (!registration || !registration.hasMember(user.getId())) throw new NotFoundError('Registration not found.');
    const event = await this.#events.findById(registration.eventId);
    const winners = await this.#judging.winners(event.id);
    const rounds = [];
    for (const round of event.rounds) {
      if (!round.resultsPublished) {
        rounds.push({ id: round.id, name: round.name, order: round.order, resultsPublished: false });
        continue;
      }
      const board = await this.#leaderboardOf(event, round);
      const row = board.rowFor(registration.id);
      const detail = await this.#judging.breakdown(round.id, registration.id);
      rounds.push({
        id: round.id,
        name: round.name,
        order: round.order,
        resultsPublished: true,
        rank: row?.rank ?? null,
        of: board.rankedCount(),
        score: row?.score ?? null,
        judgesScored: row?.judgesScored ?? 0,
        criteria: detail.criteria,
        feedback: detail.feedback,
      });
    }
    const place = winners.find((w) => w.registrationId === registration.id)?.place ?? null;
    return { registration, event, rounds, place };
  }

  // ---- helpers -------------------------------------------------------------------------------

  async #leaderboardOf(event, round) {
    const registrations = await this.#registrations.listForEvent(event.id, { status: 'confirmed' });
    const totals = await this.#judging.judgeTotals(round.id);
    return Leaderboard.compute(totals, registrations.map(entryOf));
  }

  #scoringProblem(event, round) {
    if (round.resultsPublished) return 'Results of this round are published; scores are locked.';
    if (!SCORING_STATUSES.has(event.status)) return 'Scoring opens when the organizer marks the event as ongoing.';
    if (!round.hasValidCriteria()) return 'This round has no complete scoring criteria yet. Ask the organizer.';
    return null;
  }

  async #round(roundId) {
    const eventId = await this.#judging.eventIdOfRound(roundId);
    const event = eventId ? await this.#events.findById(eventId) : null;
    const round = event?.rounds.find((r) => r.id === Number(roundId));
    if (!round) throw new NotFoundError('Round not found.');
    return { event, round };
  }

  async #managedEvent(user, eventId) {
    const event = await this.#events.findById(eventId);
    if (!event) throw new NotFoundError('Event not found.');
    if (!this.#canManage(user, event)) throw new ForbiddenError('You can only manage judging of your own events.');
    return event;
  }

  async #managedRound(user, roundId) {
    if (!user.can(P.JUDGE_ASSIGN)) throw new ForbiddenError('Only organizers manage judging.');
    const found = await this.#round(roundId);
    if (!this.#canManage(user, found.event)) throw new ForbiddenError('You can only manage judging of your own events.');
    return found;
  }

  async #assignedRound(judge, roundId) {
    this.#assertJudge(judge);
    const { event, round } = await this.#round(roundId);
    const assignment = await this.#judging.findAssignment(round.id, judge.getId());
    if (!assignment) throw new ForbiddenError('You are not assigned to this round.');
    return { event, round, assignment };
  }

  #assertJudge(user) {
    if (!user.can(P.SCORE_SUBMIT) || user.getRole() !== 'judge') throw new ForbiddenError('Only judges score entries.');
  }

  async #isStaffOf(viewer, event, round) {
    if (!viewer) return false;
    if (this.#canManage(viewer, event)) return true;
    return viewer.getRole() === 'judge' && (await this.#judging.findAssignment(round.id, viewer.getId())) !== null;
  }

  #canManage(user, event) {
    return event.isOwnedBy(user) || user.can(P.EVENT_MANAGE_ANY);
  }
}

module.exports = ScoringService;
