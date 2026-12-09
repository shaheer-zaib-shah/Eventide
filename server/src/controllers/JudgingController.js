// HTTP layer for Module 5. Each handler reads the request, calls
// ScoringService and shapes the JSON; rules live in the service.
class JudgingController {
  #scoringService;

  constructor({ scoringService }) {
    this.#scoringService = scoringService;
  }

  // GET /api/judges (Organizer, Admin)
  judges = async (req, res) => {
    res.json({ judges: await this.#scoringService.listJudges(req.user) });
  };

  // GET /api/events/:id/judging (own event's organizer, Admin)
  eventJudging = async (req, res) => {
    res.json(JudgingController.#judgingJSON(await this.#scoringService.eventJudging(req.user, req.params.id)));
  };

  // POST /api/rounds/:id/judges { judgeId } — FR-JDG-01
  assign = async (req, res) => {
    const result = await this.#scoringService.assignJudge(req.user, req.params.id, req.body.judgeId);
    res.status(201).json(JudgingController.#judgingJSON(result));
  };

  // DELETE /api/rounds/:id/judges/:judgeId
  unassign = async (req, res) => {
    res.json(JudgingController.#judgingJSON(await this.#scoringService.removeJudge(req.user, req.params.id, req.params.judgeId)));
  };

  // GET /api/judging/rounds (Judge) — FR-JDG-02
  myRounds = async (req, res) => {
    res.json({ rounds: await this.#scoringService.myRounds(req.user) });
  };

  // GET /api/rounds/:id/sheet (Judge)
  sheet = async (req, res) => {
    const { event, round, entries, canScore, notice } = await this.#scoringService.sheet(req.user, req.params.id);
    res.json({ event: event.toSummaryJSON(), round: round.toPublicJSON(), entries, canScore, notice });
  };

  // PUT /api/rounds/:id/scores/:registrationId (Judge) — FR-JDG-03, UC-08
  saveScores = async (req, res) => {
    const { registrationId, total, leaderboard } = await this.#scoringService.saveScores(req.user, req.params.id, req.params.registrationId, req.body);
    res.json({ registrationId, total, leaderboard: leaderboard.toJSON() });
  };

  // GET /api/rounds/:id/leaderboard — FR-JDG-04, UC-09
  leaderboard = async (req, res) => {
    const { event, round, leaderboard } = await this.#scoringService.leaderboard(req.user ?? null, req.params.id);
    res.json({ event: event.toSummaryJSON(), round: JudgingController.#roundJSON(round), leaderboard: leaderboard.toJSON() });
  };

  // GET /api/leaderboards — rounds this viewer can open
  leaderboards = async (req, res) => {
    res.json({ events: await this.#scoringService.leaderboards(req.user ?? null) });
  };

  // POST /api/rounds/:id/publish — FR-JDG-05, UC-10
  publish = async (req, res) => {
    const { event, roundId, leaderboard, winners } = await this.#scoringService.publish(req.user, req.params.id);
    res.json({ event: event.toPublicJSON(), roundId, leaderboard: leaderboard.toJSON(), winners });
  };

  // GET /api/events/:id/winners — public
  winners = async (req, res) => {
    res.json({ winners: await this.#scoringService.winners(req.params.id, req.user ?? null) });
  };

  // GET /api/registrations/:id/results (member of the registration) — FR-JDG-06
  results = async (req, res) => {
    const { registration, event, rounds, place } = await this.#scoringService.results(req.user, req.params.id);
    res.json({ registration: registration.toJSON(), event: event.toSummaryJSON(), rounds, place });
  };

  static #roundJSON(round) {
    const { id, name, order, startsAt, endsAt, criteria, resultsPublished } = round.toPublicJSON();
    return { id, name, order, startsAt, endsAt, criteria, resultsPublished };
  }

  static #judgingJSON({ event, rounds }) {
    return {
      event: event.toSummaryJSON(),
      rounds: rounds.map(({ round, judges, entries, scoredEntries }) => ({
        ...JudgingController.#roundJSON(round),
        judges,
        entries,
        scoredEntries,
      })),
    };
  }
}

module.exports = JudgingController;
