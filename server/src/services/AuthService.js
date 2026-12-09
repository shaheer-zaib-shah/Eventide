// Sign-up, login and account lock (FR-UM-01..05, UC-01, UC-02).
const { AuthError, ConflictError, ValidationError } = require('../errors');

const SELF_SIGNUP_ROLES = new Set(['participant', 'sponsor']); // BR-15
const LOCK_POLICY = Object.freeze({ maxAttempts: 5, lockMinutes: 15 }); // FR-UM-05
const INVALID_LOGIN = 'Invalid email or password'; // same answer for unknown e-mail and wrong password

class AuthService {
  #users;
  #hasher;
  #tokens;
  #dummyHash = null;

  constructor({ userRepository, passwordHasher, tokenService }) {
    this.#users = userRepository;
    this.#hasher = passwordHasher;
    this.#tokens = tokenService;
  }

  static get lockPolicy() {
    return LOCK_POLICY;
  }

  // Public sign-up: Participant or Sponsor only. Returns the new User.
  async signUp(data) {
    if (!SELF_SIGNUP_ROLES.has(data.role)) {
      throw new ValidationError('You can only sign up as a Participant or Sponsor.', { field: 'role' });
    }
    return this.#createAccount(data);
  }

  // Admin creates staff accounts (FR-UM-03, FR-UM-07).
  async createStaffAccount(data) {
    if (!['organizer', 'judge'].includes(data.role)) {
      throw new ValidationError('Admins can create Organizer and Judge accounts.', { field: 'role' });
    }
    return this.#createAccount(data);
  }

  // UC-02: check lock, then password, then active flag. Returns { token, user }.
  async login(email, password) {
    const user = await this.#users.findByEmail(email);

    if (!user) {
      await this.#hasher.compare(password, await this.#getDummyHash()); // same timing as a real check
      throw new AuthError(INVALID_LOGIN);
    }

    if (user.isLocked()) {
      throw this.#lockedError(user.minutesUntilUnlock());
    }

    if (!(await user.verifyPassword(password))) {
      const state = await this.#users.recordFailedLogin(user.getId(), LOCK_POLICY);
      if (state.lockSecondsLeft > 0) {
        throw this.#lockedError(Math.ceil(state.lockSecondsLeft / 60));
      }
      throw new AuthError(INVALID_LOGIN);
    }

    if (!user.isActive()) {
      throw new AuthError('Account disabled');
    }

    await this.#users.resetFailedLogins(user.getId());
    return { token: this.#tokens.issue(user), user };
  }

  // Turns a JWT into the current User subclass. The role and active flag are
  // read again from the database, so a deactivated user is shut out at once
  // even if their token has not expired yet (SDS 5, "Authentication").
  async authenticateToken(token, { purpose = 'session' } = {}) {
    if (!token) throw new AuthError('Please log in.', { reason: 'TOKEN_MISSING' });
    const verified = this.#tokens.verify(token);
    if (verified.purpose !== purpose) throw new AuthError('Please log in.', { reason: 'TOKEN_INVALID' });
    const { userId } = verified;
    const user = await this.#users.findById(userId);
    if (!user) throw new AuthError('Please log in.', { reason: 'USER_NOT_FOUND' });
    if (!user.isActive()) throw new AuthError('Account disabled', { reason: 'ACCOUNT_DISABLED' });
    return user;
  }

  async #createAccount(data) {
    if (await this.#users.emailExists(data.email)) {
      throw new ConflictError('Email already registered', { field: 'email' });
    }
    const passwordHash = await this.#hasher.hash(data.password);
    // The unique index still guards against two sign-ups racing (mapped to the same 409).
    return this.#users.create({ ...data, passwordHash });
  }

  #lockedError(minutes) {
    const n = Math.max(1, minutes);
    return new AuthError(`Account locked, try again in ${n} minute${n === 1 ? '' : 's'}`, {
      reason: 'ACCOUNT_LOCKED',
      retryAfterMinutes: n,
    });
  }

  async #getDummyHash() {
    if (!this.#dummyHash) this.#dummyHash = await this.#hasher.hash('not-a-real-password-1');
    return this.#dummyHash;
  }
}

module.exports = AuthService;
