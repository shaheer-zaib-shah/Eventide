// Labels for Module 8 (sponsorship).
export const SPONSORSHIP_STATUS = {
  pending_payment: { label: 'Pending payment', badge: 'badge-reg-pending_payment' },
  active: { label: 'Active', badge: 'badge-reg-confirmed' },
  cancelled: { label: 'Cancelled', badge: 'badge-reg-cancelled' },
};

export const DELIVERABLE_STATUS = [
  { value: 'pending', label: 'Pending' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'delivered', label: 'Delivered' },
];

export const DELIVERABLE_LABEL = Object.fromEntries(DELIVERABLE_STATUS.map((s) => [s.value, s.label]));

// Events that take sponsors (FR-SPN-02).
export const takesSponsors = (event) => event.status === 'published' || event.status === 'ongoing';

// The Admin types one benefit per line.
export function benefitsFromText(text) {
  return text
    .split('\n')
    .map((b) => b.trim())
    .filter(Boolean);
}

export function priceText(price, money) {
  return price === 0 ? 'Free (in kind)' : money(price);
}

export function slotsText(pkg) {
  if (pkg.soldOut) return 'Sold out';
  return `${pkg.slotsLeft} of ${pkg.maxSponsors} left`;
}
