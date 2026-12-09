// Labels and date sums for Module 9 (accommodation).
export const ROOM_TYPES = [
  { value: 'single', label: 'Single', holds: '1 guest' },
  { value: 'double', label: 'Double', holds: '2 guests' },
  { value: 'dormitory', label: 'Dormitory', holds: '3 to 12 guests' },
];

export const ROOM_TYPE_LABEL = Object.fromEntries(ROOM_TYPES.map((t) => [t.value, t.label]));

export const STAY_STATUS = {
  pending_payment: { label: 'Waiting for payment', badge: 'badge-reg-pending_payment' },
  waitlisted: { label: 'Wait-listed', badge: 'badge-reg-cancelled' },
  allocated: { label: 'Room given', badge: 'badge-reg-confirmed' },
  checked_in: { label: 'Checked in', badge: 'badge-reg-confirmed' },
  checked_out: { label: 'Checked out', badge: 'badge-reg-expired' },
  cancelled: { label: 'Withdrawn', badge: 'badge-reg-cancelled' },
};

const DAY_MS = 86400000;
const dayNumber = (date) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;

// '2026-12-19' + 1 → '2026-12-20' (no time zone can shift it).
export const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

export function nightsBetween(checkIn, checkOut) {
  if (!checkIn || !checkOut) return 0;
  return Math.max(0, dayNumber(checkOut) - dayNumber(checkIn));
}

// 'Sat, 19 Dec 2026' for a plain date (same style as formatDay).
export function stayDay(date) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export const nightsText = (n) => `${n} night${n === 1 ? '' : 's'}`;
