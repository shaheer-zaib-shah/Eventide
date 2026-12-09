// An event an Organizer lists (FR-EV-01). Each event has its own time window
// and one or more rounds. Status rules (FR-EV-10) live here so every caller
// uses the same flow: DRAFT -> PUBLISHED -> ONGOING -> COMPLETED, or CANCELLED.
const TimeSlot = require('./TimeSlot');

const STATUS = Object.freeze({
  DRAFT: 'draft',
  PUBLISHED: 'published',
  ONGOING: 'ongoing',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
});

const NEXT_STATUSES = Object.freeze({
  draft: ['published', 'cancelled'],
  published: ['ongoing', 'cancelled'],
  ongoing: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
});

class Event {
  #id;
  #organizer;
  #title;
  #category;
  #description;
  #rules;
  #type;
  #minTeamSize;
  #maxTeamSize;
  #maxEntries;
  #fee;
  #prizePool;
  #paymentDetails;
  #window;
  #status;
  #rounds;
  #entriesTaken;
  #firstRoundAt;
  #venueSummary;
  #createdAt;

  constructor(data) {
    this.#id = data.id;
    this.#organizer = data.organizer; // { id, name }
    this.#title = data.title;
    this.#category = data.category;
    this.#description = data.description ?? '';
    this.#rules = data.rules ?? '';
    this.#type = data.type;
    this.#minTeamSize = data.minTeamSize ?? null;
    this.#maxTeamSize = data.maxTeamSize ?? null;
    this.#maxEntries = data.maxEntries;
    this.#fee = Number(data.fee ?? 0);
    this.#prizePool = Number(data.prizePool ?? 0);
    this.#paymentDetails = data.paymentDetails ?? '';
    this.#window = data.window;
    this.#status = data.status ?? STATUS.DRAFT;
    this.#rounds = data.rounds ?? [];
    this.#entriesTaken = data.entriesTaken ?? 0;
    this.#firstRoundAt = data.firstRoundAt ? new Date(data.firstRoundAt) : null;
    this.#venueSummary = data.venueSummary ?? null;
    this.#createdAt = data.createdAt ?? null;
  }

  static fromRow(row, rounds = []) {
    return new Event({
      id: row.event_id,
      organizer: { id: row.organizer_id, name: row.organizer_name ?? null },
      title: row.title,
      category: row.category,
      description: row.description,
      rules: row.rules,
      type: row.event_type,
      minTeamSize: row.min_team_size,
      maxTeamSize: row.max_team_size,
      maxEntries: row.max_entries,
      fee: row.fee,
      prizePool: row.prize_pool,
      paymentDetails: row.payment_details,
      window: new TimeSlot(row.starts_at, row.ends_at),
      status: row.status,
      rounds,
      // Confirmed and held registrations (v_event_seats).
      entriesTaken: Number(row.entries_taken ?? 0),
      firstRoundAt: row.first_round_at ?? null,
      venueSummary: row.first_venue_name ? { name: row.first_venue_name, others: Math.max(0, (row.venue_count ?? 1) - 1) } : null,
      createdAt: row.created_at,
    });
  }

  // Seats an event needs in a venue (FR-EV-04): participants, or teams x biggest team.
  static seatsNeeded({ type, maxEntries, maxTeamSize }) {
    return type === 'team' ? maxEntries * maxTeamSize : maxEntries;
  }

  // "30 teams × 4" or "60 participants", for capacity messages.
  static describeSeats({ type, maxEntries, maxTeamSize }) {
    return type === 'team' ? `${maxEntries} teams × ${maxTeamSize}` : `${maxEntries} participants`;
  }

  get id() {
    return this.#id;
  }

  get organizerId() {
    return this.#organizer.id;
  }

  get title() {
    return this.#title;
  }

  get fee() {
    return this.#fee;
  }

  get paymentDetails() {
    return this.#paymentDetails;
  }

  // Where to send the fee (Module 4): a paid event cannot be published without it.
  needsPaymentDetails() {
    return this.#fee > 0 && !this.#paymentDetails.trim();
  }

  get type() {
    return this.#type;
  }

  get maxEntries() {
    return this.#maxEntries;
  }

  get maxTeamSize() {
    return this.#maxTeamSize;
  }

  get window() {
    return this.#window;
  }

  get status() {
    return this.#status;
  }

  get rounds() {
    return [...this.#rounds];
  }

  get entriesTaken() {
    return this.#entriesTaken;
  }

  // Team size limits of a team event (FR-REG-02).
  teamLimits() {
    return { minTeamSize: this.#minTeamSize, maxTeamSize: this.#maxTeamSize };
  }

  describeSeats() {
    return Event.describeSeats({ type: this.#type, maxEntries: this.#maxEntries, maxTeamSize: this.#maxTeamSize });
  }

  seatsNeeded() {
    return Event.seatsNeeded({ type: this.#type, maxEntries: this.#maxEntries, maxTeamSize: this.#maxTeamSize });
  }

  entriesLeft() {
    return Math.max(0, this.#maxEntries - this.#entriesTaken);
  }

  isOwnedBy(user) {
    return user.getId() === this.#organizer.id;
  }

  // Drafts are private to their organizer (and the Admin); everything else is public.
  isPublic() {
    return this.#status !== STATUS.DRAFT;
  }

  // Organizers may still change a draft, a published or an ongoing event.
  isEditable() {
    return [STATUS.DRAFT, STATUS.PUBLISHED, STATUS.ONGOING].includes(this.#status);
  }

  canMoveTo(status) {
    return NEXT_STATUSES[this.#status].includes(status);
  }

  // FR-EV-10: registration is open only while PUBLISHED and before the first round starts.
  isRegistrationOpen(now = new Date()) {
    if (this.#status !== STATUS.PUBLISHED) return false;
    const firstStart = this.#rounds.length
      ? Math.min(...this.#rounds.map((r) => r.slot.start.getTime()))
      : (this.#firstRoundAt ?? this.#window.start).getTime();
    return now.getTime() < firstStart;
  }

  toSummaryJSON() {
    return {
      id: this.#id,
      title: this.#title,
      category: this.#category,
      type: this.#type,
      minTeamSize: this.#minTeamSize,
      maxTeamSize: this.#maxTeamSize,
      maxEntries: this.#maxEntries,
      entriesLeft: this.entriesLeft(),
      fee: this.#fee,
      prizePool: this.#prizePool,
      ...this.#window.toJSON(),
      status: this.#status,
      registrationOpen: this.isRegistrationOpen(),
      // Venue of the first round, and how many other venues later rounds use.
      venue: this.#venueSummary ? { ...this.#venueSummary } : null,
      organizer: { ...this.#organizer },
    };
  }

  toPublicJSON() {
    return {
      ...this.toSummaryJSON(),
      description: this.#description,
      rules: this.#rules,
      paymentDetails: this.#paymentDetails,
      seatsNeeded: this.seatsNeeded(),
      rounds: this.#rounds.map((r) => r.toPublicJSON()),
      createdAt: this.#createdAt,
    };
  }
}

Event.STATUS = STATUS;

module.exports = Event;
