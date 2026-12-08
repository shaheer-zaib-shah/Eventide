// One participant on their own (FR-REG-01): one seat, one member.
const Registration = require('./Registration');

class IndividualRegistration extends Registration {
  #participant;

  // participant: { id, fullName, email }
  constructor({ participant, ...rest }) {
    super(rest);
    this.#participant = { ...participant, isLeader: true };
  }

  kind() {
    return 'individual';
  }

  seatCount() {
    return 1;
  }

  members() {
    return [{ ...this.#participant }];
  }

  ownerId() {
    return this.#participant.id;
  }
}

module.exports = IndividualRegistration;
