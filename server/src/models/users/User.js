// Abstract parent of the five roles (SDS 3.1, 3.2). Fields are private and only
// reachable through getters and methods. Subclasses override permissions(),
// getDashboard() and canJoinChat(); callers use them through this parent type
// and never check the role with if/else chains.
const bcrypt = require('bcryptjs');

class User {
  #id;
  #fullName;
  #email;
  #passwordHash;
  #gender;
  #phone;
  #isActive;
  #failedLogins;
  #lockSecondsLeft;
  #createdAt;

  constructor({ id, fullName, email, passwordHash, gender = null, phone = null, isActive = true, failedLogins = 0, lockSecondsLeft = 0, createdAt = null }) {
    if (new.target === User) {
      throw new TypeError('User is abstract: create Admin, Organizer, Participant, Judge or Sponsor.');
    }
    this.#id = id;
    this.#fullName = fullName;
    this.#email = email;
    this.#passwordHash = passwordHash;
    this.#gender = gender;
    this.#phone = phone;
    this.#isActive = isActive;
    this.#failedLogins = failedLogins;
    this.#lockSecondsLeft = lockSecondsLeft;
    this.#createdAt = createdAt;
  }

  // ---- role-specific behaviour (overridden) ----------------------------------

  /** @returns {string} */
  getRole() {
    throw new Error(`${this.constructor.name} must implement getRole()`);
  }

  /** @returns {Set<string>} permission names from permissions.js */
  permissions() {
    throw new Error(`${this.constructor.name} must implement permissions()`);
  }

  /** @returns {{ title: string, menu: {label: string, path: string}[], widgets: string[] }} widgets: what DashboardService builds for this role */
  getDashboard() {
    throw new Error(`${this.constructor.name} must implement getDashboard()`);
  }

  /**
   * May this user read and write the chat of `event` (BR-11)?
   * @param {{ organizerId: number }} event
   * @param {{ isAssignedJudge?: boolean, hasConfirmedRegistration?: boolean }} ctx
   */
  // eslint-disable-next-line no-unused-vars -- documented signature for subclasses
  canJoinChat(event, ctx) {
    return false;
  }

  // Role-specific public fields, merged into toPublicJSON().
  profileFields() {
    return {};
  }

  // ---- shared behaviour -------------------------------------------------------

  getId() {
    return this.#id;
  }

  getFullName() {
    return this.#fullName;
  }

  getEmail() {
    return this.#email;
  }

  getGender() {
    return this.#gender;
  }

  getPhone() {
    return this.#phone;
  }

  isActive() {
    return this.#isActive;
  }

  can(permission) {
    return this.permissions().has(permission);
  }

  async verifyPassword(plain) {
    return bcrypt.compare(plain, this.#passwordHash);
  }

  // FR-UM-05. The database works out the seconds left on the lock with its own
  // clock (the same clock that set it), so a clock difference between the app
  // server and the database cannot shorten or lengthen a lock.
  isLocked() {
    return this.#lockSecondsLeft > 0;
  }

  minutesUntilUnlock() {
    return Math.ceil(this.#lockSecondsLeft / 60);
  }

  getFailedLogins() {
    return this.#failedLogins;
  }

  // Safe to send to the browser: never includes the password hash or lock data.
  toPublicJSON() {
    return {
      id: this.#id,
      fullName: this.#fullName,
      email: this.#email,
      role: this.getRole(),
      gender: this.#gender,
      phone: this.#phone,
      isActive: this.#isActive,
      createdAt: this.#createdAt,
      ...this.profileFields(),
    };
  }
}

module.exports = User;
