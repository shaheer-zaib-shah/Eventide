// Issues and checks JWTs (FR-UM-04: valid 8 hours, contains user ID and role).
const jwt = require('jsonwebtoken');
const { AuthError } = require('../errors');

class TokenService {
  #secret;
  #expiresIn;

  constructor({ secret, expiresIn = '8h' }) {
    this.#secret = secret;
    this.#expiresIn = expiresIn;
  }

  issue(user) {
    return jwt.sign({ sub: String(user.getId()), role: user.getRole() }, this.#secret, {
      expiresIn: this.#expiresIn,
      algorithm: 'HS256',
    });
  }

  // Returns { userId, role } or throws AuthError (FR-UM-09).
  verify(token) {
    try {
      const payload = jwt.verify(token, this.#secret, { algorithms: ['HS256'] });
      return { userId: Number(payload.sub), role: payload.role };
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        throw new AuthError('Your session has expired. Please log in again.', { reason: 'TOKEN_EXPIRED' });
      }
      throw new AuthError('Please log in.', { reason: 'TOKEN_INVALID' });
    }
  }
}

module.exports = TokenService;
