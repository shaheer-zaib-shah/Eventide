// Translates PostgreSQL errors into AppErrors (SDS 7.4) so that a constraint
// failure reads like a rule failure. Raw SQL messages never reach the client.
const {
  ConflictError,
  ValidationError,
  RuleViolationError,
  ServiceUnavailableError,
} = require('./index');

// Messages for named constraints, filled in by each module as it adds constraints.
// Key: constraint name from schema.sql, value: what the user should read.
const CONSTRAINT_MESSAGES = new Map([
  ['app_settings_dates_order', 'The convention must end on or after its start date.'],
  ['app_settings_hold_range', 'Seat-hold time must be between 1 and 168 hours.'],
  // Module 1 — users
  ['users_email_lower_key', 'Email already registered'],
  ['users_email_format', 'Email must be a valid e-mail address.'],
  ['users_full_name_not_blank', 'Full name must have at least 2 characters.'],
  ['users_participant_fields', 'Participants must give gender, university and phone.'],
  ['users_sponsor_fields', 'Sponsors must give a company name.'],
]);

// Node/pg network failures that mean "database unreachable".
const CONNECTION_ERROR_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN']);

class DbErrorMapper {
  // True when the error came from PostgreSQL or the driver's connection.
  static isDatabaseError(err) {
    if (!err || typeof err.code !== 'string') return false;
    return /^[0-9A-Z]{5}$/.test(err.code) || CONNECTION_ERROR_CODES.has(err.code);
  }

  static map(err) {
    const constraint = err.constraint || null;
    const known = constraint ? CONSTRAINT_MESSAGES.get(constraint) : null;
    const details = constraint ? { constraint } : null;

    switch (err.code) {
      case '23505': // unique_violation
        return new ConflictError(known || 'This record already exists.', details);
      case '23P01': // exclusion_violation (e.g. venue clash)
        return new ConflictError(known || 'This overlaps an existing booking.', details);
      case '23503': // foreign_key_violation
        return new ValidationError(known || 'A referenced record does not exist.', details);
      case '23502': // not_null_violation
        return new ValidationError(known || 'A required value is missing.', err.column ? { field: err.column } : null);
      case '22P02': // invalid_text_representation (e.g. bad enum or number)
      case '22003': // numeric_value_out_of_range
      case '22001': // string_data_right_truncation
        return new ValidationError(known || 'A value has the wrong format or is too long.', details);
      case '23514': // check_violation
        return new RuleViolationError(known || 'This breaks a data rule.', details);
      default:
        if (CONNECTION_ERROR_CODES.has(err.code) || /^(08|53|57P)/.test(err.code)) {
          // 08xxx connection, 53xxx insufficient resources/quota, 57Pxx shutdown
          return new ServiceUnavailableError();
        }
        return null; // unknown database error -> handled as a 500
    }
  }
}

module.exports = DbErrorMapper;
