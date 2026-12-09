// Helpers for Module 5 (judging).
export const PLACE_LABEL = { 1: 'Winner', 2: 'Second', 3: 'Third' };

export const score = (n) => (n === null || n === undefined ? 'Not scored' : Number(n).toFixed(2));

// A judge's total out of 10 from the marks typed so far; null until every mark is valid.
export function liveTotal(criteria, marks) {
  let sum = 0;
  for (const c of criteria) {
    const raw = marks[c.id];
    if (raw === undefined || raw === '') return null;
    const m = Number(raw);
    if (!Number.isFinite(m) || m < 0 || m > c.maxMarks) return null;
    sum += (m / c.maxMarks) * c.weight;
  }
  return Math.round((sum / 10) * 100) / 100;
}

export function markProblem(criterion, raw) {
  if (raw === undefined || raw === '') return null;
  const m = Number(raw);
  if (!Number.isFinite(m) || m < 0 || m > criterion.maxMarks) return `0 to ${criterion.maxMarks}`;
  if (!/^\d+(\.\d{1,2})?$/.test(String(raw).trim())) return 'At most 2 decimals';
  return null;
}
