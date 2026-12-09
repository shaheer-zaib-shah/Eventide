// Small helpers for the event chat page.
export const MAX_MESSAGE = 1000;

// "08:43" for today, "12 Mar 08:43" for other days.
export function chatTime(iso, now = new Date()) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return time;
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${time}`;
}

// Older pages loaded by scrolling up, followed by the latest page (which is
// refreshed by polling). Messages present in both come from the latest page,
// so a removal there wins.
export function mergeMessages(older, latest) {
  const firstLatest = latest[0]?.id ?? Infinity;
  return [...older.filter((m) => m.id < firstLatest), ...latest];
}
