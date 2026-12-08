// Profile and admin user management (FR-UM-07, FR-UM-08).
const { NotFoundError, ValidationError, RuleViolationError } = require('../errors');

// Which profile fields each role may edit.
const EDITABLE_BY_ROLE = {
  participant: ['fullName', 'phone', 'university'],
  sponsor: ['fullName', 'phone', 'companyName'],
  organizer: ['fullName', 'phone'],
  judge: ['fullName', 'phone'],
  admin: ['fullName', 'phone'],
};

class UserService {
  #users;
  #hasher;

  constructor({ userRepository, passwordHasher }) {
    this.#users = userRepository;
    this.#hasher = passwordHasher;
  }

  async getById(userId) {
    const user = await this.#users.findById(userId);
    if (!user) throw new NotFoundError('User not found.');
    return user;
  }

  async updateProfile(user, changes) {
    const allowed = EDITABLE_BY_ROLE[user.getRole()];
    const notAllowed = Object.keys(changes).filter((key) => !allowed.includes(key));
    if (notAllowed.length) {
      throw new ValidationError(`${notAllowed[0]} cannot be changed for your account.`, { field: notAllowed[0] });
    }
    return this.#users.updateProfile(user.getId(), changes);
  }

  // FR-UM-08: the current password is required; a wrong one is a 400 field error.
  async changePassword(user, currentPassword, newPassword) {
    if (!(await user.verifyPassword(currentPassword))) {
      throw new ValidationError('Current password is incorrect.', { field: 'currentPassword' });
    }
    if (currentPassword === newPassword) {
      throw new ValidationError('The new password must be different from the current one.', { field: 'newPassword' });
    }
    await this.#users.updatePasswordHash(user.getId(), await this.#hasher.hash(newPassword));
  }

  async listUsers(filters) {
    return this.#users.search(filters);
  }

  async setActive(admin, userId, isActive) {
    if (admin.getId() === userId && !isActive) {
      throw new RuleViolationError('You cannot deactivate your own account.');
    }
    const user = await this.#users.setActive(userId, isActive);
    if (!user) throw new NotFoundError('User not found.');
    return user;
  }
}

module.exports = UserService;
