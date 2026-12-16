// How Module 2 shows events: labels, dates, money and places. Times are shown
// in the browser's own time zone; the server stores them as exact instants.

export const CATEGORIES = [
  { value: 'tech', label: 'Tech' },
  { value: 'business', label: 'Business' },
  { value: 'gaming', label: 'Gaming' },
  { value: 'general', label: 'General' },
];
export const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.label]));

export const STATUS_LABEL = {
  draft: 'Draft',
  published: 'Published',
  ongoing: 'Ongoing',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

// The organizer's next step for each status, and the label of its button.
export const NEXT_STATUS = {
  draft: { status: 'published', label: 'Publish' },
  published: { status: 'ongoing', label: 'Mark as ongoing' },
  ongoing: { status: 'completed', label: 'Mark as completed' },
};

export const VENUE_TYPES = [
  { value: 'hall', label: 'Hall' },
  { value: 'auditorium', label: 'Auditorium' },
  { value: 'lab', label: 'Lab' },
  { value: 'classroom', label: 'Classroom' },
  { value: 'outdoor', label: 'Outdoor' },
];
export const VENUE_TYPE_LABEL = Object.fromEntries(VENUE_TYPES.map((t) => [t.value, t.label]));

const pad = (n) => String(n).padStart(2, '0');

export function formatDay(iso) {
  return new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatTime(iso) {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// The local calendar date of an instant, as "2027-03-12".
export function localDate(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// "Fri 12 Mar 2027 · 09:00–12:00", or both days when it runs past midnight.
export function formatRange(startIso, endIso) {
  if (localDate(startIso) === localDate(endIso)) {
    return `${formatDay(startIso)} · ${formatTime(startIso)}–${formatTime(endIso)}`;
  }
  return `${formatDay(startIso)} ${formatTime(startIso)} – ${formatDay(endIso)} ${formatTime(endIso)}`;
}

// Date and time inputs (local) -> ISO instant for the API, or null if incomplete.
export function toIso(date, time) {
  if (!date || !time) return null;
  const d = new Date(`${date}T${time}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function money(amount) {
  return amount > 0 ? `PKR ${Number(amount).toLocaleString('en-US', { maximumFractionDigits: 2 })}` : 'Free';
}

// For totals and income, where nothing collected is "PKR 0", not "Free".
export function moneyTotal(amount) {
  return amount > 0 ? money(amount) : 'PKR 0';
}

export function entryText(event) {
  if (event.type !== 'team') return 'Individual';
  return event.minTeamSize === event.maxTeamSize
    ? `Teams of ${event.maxTeamSize}`
    : `Teams of ${event.minTeamSize}–${event.maxTeamSize}`;
}

export function unitWord(event, count) {
  if (event.type === 'team') return count === 1 ? 'team' : 'teams';
  return count === 1 ? 'place' : 'places';
}

export function placesText(event) {
  if (event.entriesLeft === 0) return `Full · ${event.maxEntries} ${unitWord(event, event.maxEntries)}`;
  return `${event.entriesLeft} of ${event.maxEntries} ${unitWord(event, event.maxEntries)} left`;
}

export function takenPercent(event) {
  if (!event.maxEntries) return 0;
  return Math.round(((event.maxEntries - event.entriesLeft) / event.maxEntries) * 100);
}

// One line for the card and the details page.
export function registrationText(event) {
  if (event.status === 'cancelled') return 'Cancelled';
  if (event.status === 'completed') return 'Finished';
  if (event.entriesLeft === 0) return 'Full';
  return event.registrationOpen ? 'Registration open' : 'Registration closed';
}

// Seats an event needs in a venue (FR-EV-04): teams × largest team, or participants.
export function seatsNeeded({ type, maxEntries, maxTeamSize }) {
  const entries = Number(maxEntries) || 0;
  return type === 'team' ? entries * (Number(maxTeamSize) || 0) : entries;
}

// "Lab 01", or "Lab 01 + 1 more venue" when later rounds use others.
export function venueText(venue) {
  if (!venue) return '—';
  if (!venue.others) return venue.name;
  return `${venue.name} + ${venue.others} more venue${venue.others === 1 ? '' : 's'}`;
}

// ---- Module 3: registrations ----

export const REGISTRATION_STATUS = {
  pending_payment: 'Pending payment',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

export const isActiveRegistration = (r) => r.status === 'pending_payment' || r.status === 'confirmed';

// "Sun 7 Mar, 14:20"
export function formatMoment(iso) {
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${formatTime(iso)}`;
}

// "31 h", "45 min" until the hold ends ("ended" once past).
export function timeLeft(iso, now = Date.now()) {
  const minutes = Math.floor((new Date(iso).getTime() - now) / 60000);
  if (minutes <= 0) return 'ended';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h ${minutes % 60} min` : `${Math.floor(hours / 24)} days`;
}

// "Ali Raza (leader), Sara Khan"
export function memberNames(registration) {
  return registration.members.map((m) => (registration.kind === 'team' && m.isLeader ? `${m.fullName} (leader)` : m.fullName)).join(', ');
}

// A server field message without its "fieldName: " prefix, starting with a capital.
export function plainMessage(message) {
  const text = String(message ?? '').replace(/^[A-Za-z0-9.]+: /, '');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
