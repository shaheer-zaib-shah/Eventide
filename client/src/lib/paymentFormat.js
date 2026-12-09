// Labels for Module 4 (payments).
export const PAYMENT_STATUS = {
  pending: 'Awaiting verification',
  verified: 'Verified',
  rejected: 'Rejected',
  refund_pending: 'Refund due',
};

export const PAYMENT_METHODS = [
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'jazzcash', label: 'JazzCash' },
  { value: 'easypaisa', label: 'EasyPaisa' },
];

export const METHOD_LABEL = Object.fromEntries(PAYMENT_METHODS.map((m) => [m.value, m.label]));

// What a payment was for, in one line.
export function paymentItem(payment) {
  const a = payment.accommodation;
  if (a) return { title: 'Hostel stay', entry: `${a.roomType[0].toUpperCase()}${a.roomType.slice(1)} room, ${a.checkIn} to ${a.checkOut}` };
  const s = payment.sponsorship;
  if (s) return { title: s.eventTitle, entry: `${s.packageName} sponsorship` };
  const r = payment.registration;
  if (!r) return { title: payment.type, entry: '' };
  return { title: r.eventTitle, entry: r.kind === 'team' ? `Team "${r.teamName}"` : 'Individual' };
}

export function fileSize(bytes) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const MAX_RECEIPT_BYTES = 2 * 1024 * 1024;
export const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
