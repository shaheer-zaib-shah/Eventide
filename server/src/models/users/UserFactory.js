// Creates the right User subclass from a database row (SDS 3.1 «factory»), so
// req.user is an Organizer, Judge, ... and behaves like one.
const { Admin, Organizer, Participant, Judge, Sponsor } = require('./roles');

const CLASS_BY_ROLE = new Map([Admin, Organizer, Participant, Judge, Sponsor].map((cls) => [cls.ROLE, cls]));

class UserFactory {
  static ROLES = [...CLASS_BY_ROLE.keys()];

  static fromRow(row) {
    const UserClass = CLASS_BY_ROLE.get(row.role);
    if (!UserClass) {
      throw new Error(`Unknown user role "${row.role}"`);
    }
    return new UserClass({
      id: row.user_id,
      fullName: row.full_name,
      email: row.email,
      passwordHash: row.password_hash,
      gender: row.gender,
      phone: row.phone,
      university: row.university,
      companyName: row.company_name,
      isActive: row.is_active,
      failedLogins: row.failed_logins,
      lockSecondsLeft: row.lock_seconds_left ?? 0,
      createdAt: row.created_at,
    });
  }
}

module.exports = UserFactory;
