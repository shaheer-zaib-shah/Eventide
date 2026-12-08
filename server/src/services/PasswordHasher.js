// bcrypt hashing (NFR-03: bcrypt, cost 10). Wrapped in a class so services
// depend on "a hasher", and tests can use a faster cost.
const bcrypt = require('bcryptjs');

class PasswordHasher {
  #cost;

  constructor({ cost = 10 } = {}) {
    this.#cost = cost;
  }

  hash(plain) {
    return bcrypt.hash(plain, this.#cost);
  }

  compare(plain, hash) {
    return bcrypt.compare(plain, hash);
  }
}

module.exports = PasswordHasher;
