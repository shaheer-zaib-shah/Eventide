// A team in one event (FR-REG-02): a name, a leader and members, kept in a
// Map<userId, member> so duplicate checks are a lookup (SDS 3.5).
class Team {
  #id;
  #name;
  #leaderId;
  #members;

  // members: [{ id, fullName, email, isLeader }]
  constructor({ id = null, name, leaderId, members }) {
    this.#id = id;
    this.#name = name.trim();
    this.#leaderId = leaderId;
    this.#members = new Map(members.map((m) => [m.id, { ...m, isLeader: m.id === leaderId }]));
  }

  get id() {
    return this.#id;
  }

  get name() {
    return this.#name;
  }

  get leaderId() {
    return this.#leaderId;
  }

  size() {
    return this.#members.size;
  }

  hasMember(userId) {
    return this.#members.has(userId);
  }

  members() {
    return [...this.#members.values()];
  }

  toJSON() {
    return { id: this.#id, name: this.#name, leaderId: this.#leaderId };
  }
}

module.exports = Team;
