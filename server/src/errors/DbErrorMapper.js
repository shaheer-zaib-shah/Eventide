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
  ['app_settings_hold_range', 'Seat-hold time must be between 1 and 168 hours.'],
  // Module 1 — users
  ['users_email_lower_key', 'Email already registered'],
  ['users_email_format', 'Email must be a valid e-mail address.'],
  ['users_full_name_not_blank', 'Full name must have at least 2 characters.'],
  ['users_participant_fields', 'Participants must give gender, university and phone.'],
  ['users_sponsor_fields', 'Sponsors must give a company name.'],
  // Module 2 — venues, events, rounds, criteria
  ['venues_name_lower_key', 'A venue with this name already exists.'],
  ['venues_name_not_blank', 'Venue name must have at least 2 characters.'],
  ['venues_capacity_range', 'Venue capacity must be between 1 and 100000.'],
  ['events_title_not_blank', 'Event title must have at least 3 characters.'],
  ['events_time_order', 'An event must end after it starts.'],
  ['events_fee_range', 'The registration fee cannot be negative.'],
  ['events_prize_range', 'The prize pool cannot be negative.'],
  ['events_entries_range', 'An event must allow at least 1 participant or team.'],
  ['events_team_sizes', 'Team events need a minimum of at least 2 and a maximum of at most 10, with minimum <= maximum.'],
  ['event_rounds_no_overlap', 'This venue is already booked at that time.'],
  ['event_rounds_time_order', 'A round must end after it starts.'],
  ['event_rounds_within_event', "Round times must lie inside the event's time window."],
  ['event_rounds_order_key', 'Two rounds of an event cannot have the same order.'],
  ['round_criteria_name_key', 'Each criterion of a round needs a different name.'],
  ['round_criteria_marks_range', 'Maximum marks must be more than 0.'],
  ['round_criteria_weight_range', 'A criterion weight must be more than 0 and at most 100.'],
  // Module 3 — registrations
  ['registration_members_one_active', 'Someone in this entry is already registered for this event.'],
  ['teams_event_name_key', 'A team with this name is already registered for this event.'],
  ['teams_name_not_blank', 'Team name must have at least 2 characters.'],
  ['registrations_one_owner', 'A registration belongs to one participant or one team.'],
  ['registrations_seat_count', 'A registration takes at least one seat.'],
  ['registrations_hold_set', 'A pending registration needs a seat-hold end time.'],
  // Module 4 — payments
  ['payments_ref_key', 'This transaction reference has already been used.'],
  ['payments_one_verified', 'This registration is already paid and confirmed.'],
  ['payments_one_pending', 'A payment for this registration is already waiting for verification.'],
  ['payments_amount_range', 'A payment amount cannot be negative.'],
  ['payments_ref_not_blank', 'The transaction reference must have at least 4 characters.'],
  ['payments_reason_when_rejected', 'A rejection needs a reason.'],
  ['payment_receipts_type', 'The receipt must be a JPG, PNG or PDF file.'],
  ['payment_receipts_size', 'The receipt must be at most 2 MB.'],
  ['payment_receipts_key', 'This screenshot is already stored for another payment.'],
  // Module 5 — judging
  ['judge_assignments_key', 'This judge is already assigned to the round.'],
  ['judge_assignments_is_judge', 'Only Judge accounts can be assigned to a round.'],
  ['score_sheets_key', 'This judge already has a score sheet for this entry.'],
  ['score_sheets_confirmed_entry', 'Only confirmed entries of this event can be scored.'],
  ['scores_marks_min', 'Marks cannot be negative.'],
  ['scores_within_max', 'Marks must be between 0 and the criterion maximum.'],
  ['scores_criterion_in_round', 'That criterion belongs to another round.'],
  ['scores_round_published', 'Results of this round are published; scores are locked.'],
  ['scores_criterion_id_fkey', 'Judges have already scored this round, so its criteria can no longer change.'],
  ['score_sheets_assignment_id_fkey', 'This judge has already scored entries and cannot be removed.'],
  ['event_rounds_results_locked', 'Published results cannot be withdrawn.'],
  ['event_winners_place_range', 'Winners take places 1 to 3.'],
  // Module 6 — event chat
  ['chat_messages_body_length', 'A message must be 1 to 1000 characters.'],
  ['chat_messages_read_only', 'This chat is read-only'],
  ['chat_messages_event_published', 'The chat opens when the event is published.'],
  ['chat_messages_immutable', 'Chat messages cannot be edited.'],
  ['chat_messages_deleted_pair', 'A removed message must record who removed it.'],
  // Module 7 — notifications
  ['notifications_title_not_blank', 'A notification needs a title.'],
  ['notifications_link_internal', 'A notification can only link inside Eventide.'],
  ['sponsorships_package_sold_out', 'Package sold out'],
  ['sponsorships_event_open', 'Only published or ongoing events take sponsors.'],
  ['sponsorships_one_per_event', 'You already sponsor this event. Cancel that sponsorship first to choose another package.'],
  ['sponsorship_packages_price_range', 'A package price must be between 0 and 10000000.'],
  ['sponsorship_packages_slots_range', 'A package takes 1 to 20 sponsors per event.'],
  ['sponsorship_packages_benefits_count', 'A package lists 1 to 10 benefits.'],
  ['sponsorship_packages_benefits_not_blank', 'A benefit cannot be blank.'],
  ['sponsorship_deliverables_active', 'Deliverables belong to active sponsorships only.'],
  ['payments_sponsorship_one_verified', 'This sponsorship is already paid and active.'],
  ['payments_sponsorship_one_pending', 'A payment for this sponsorship is already waiting for verification.'],
  ['payments_item_matches_type', 'A payment pays for exactly one registration, sponsorship or hostel stay.'],
  // Module 9 — accommodation
  ['rooms_name_key', 'A room with this name already exists.'],
  ['rooms_capacity_fits_type', 'A Single holds 1 guest, a Double 2 and a Dormitory 3 to 12.'],
  ['rooms_name_not_blank', 'Give the room a name.'],
  ['room_type_prices_range', 'A nightly price must be between 0 and 100,000.'],
  ['accommodation_requests_one_active', 'You already have an active accommodation request. Withdraw it first to make another.'],
  ['accommodation_requests_needs_confirmed', 'You need a confirmed registration in an event before asking for a room.'],
  ['accommodation_requests_dates_window', 'Stay from the day before your first event to 12:00 noon the day after your last.'],
  ['accommodation_requests_dates_order', 'Check-out must be at least one night after check-in.'],
  ['room_allocations_capacity', 'This room is full on at least one night of the stay.'],
  ['room_allocations_gender', 'This room is for guests of the other gender.'],
  ['room_allocations_type', 'This room is not of the requested type.'],
  ['room_allocations_room_open', 'This room is closed.'],
  ['room_allocations_out_after_in', 'Only a checked-in guest can check out.'],
  ['payments_accommodation_one_verified', 'This stay is already paid.'],
  ['payments_accommodation_one_pending', 'A payment for this stay is already waiting for verification.'],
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
