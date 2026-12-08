// A team's entry (FR-REG-02, FR-REG-04): seats = team size; the size must be
// inside the event's limits and the team name unused in the event.
const Registration = require('./Registration');
const { ConflictError, RuleViolationError } = require('../../errors');

class TeamRegistration extends Registration {
  #team;

  constructor({ team, ...rest }) {
    super(rest);
    this.#team = team;
  }

  get team() {
    return this.#team;
  }

  kind() {
    return 'team';
  }

  seatCount() {
    return this.#team.size();
  }

  members() {
    return this.#team.members();
  }

  ownerId() {
    return this.#team.leaderId;
  }

  validateShape(event) {
    const { minTeamSize: min, maxTeamSize: max } = event.teamLimits();
    const size = this.#team.size();
    if (size < min || size > max) {
      const range = min === max ? `${min}` : `${min} to ${max}`;
      throw new RuleViolationError(`Team size must be ${range}, including the leader; this team has ${size}.`, {
        field: 'memberEmails',
      });
    }
  }

  validateNames(existing) {
    if (existing.teamNameTaken) {
      throw new ConflictError(`A team named "${this.#team.name}" is already registered for this event. Choose another name.`, {
        field: 'teamName',
      });
    }
  }

  toJSON() {
    return { ...super.toJSON(), team: this.#team.toJSON() };
  }
}

module.exports = TeamRegistration;
