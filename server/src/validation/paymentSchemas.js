// Request shapes for Module 4 (payments). The amount is never accepted:
// strictObject refuses any field not listed, so a client cannot even send one.
const { z } = require('zod');
const Payment = require('../models/payments/Payment');

const id = (what) => z.coerce.number({ message: `must be a ${what} ID` }).int(`must be a ${what} ID`).positive(`must be a ${what} ID`);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date (YYYY-MM-DD)');

// Sent as multipart/form-data (the receipt is a file), so every value is text.
const submitBody = z
  .strictObject({
  registrationId: id('registration').optional(),
  sponsorshipId: id('sponsorship').optional(),
  accommodationRequestId: id('accommodation request').optional(),
  method: z.enum(Payment.METHODS, { message: 'must be bank_transfer, jazzcash or easypaisa' }),
  transactionRef: z
    .string({ message: 'is required' })
    .trim()
    .min(4, 'must be at least 4 characters')
    .max(60, 'must be at most 60 characters')
    .regex(/^[A-Za-z0-9][A-Za-z0-9 ./_-]*$/, 'use letters, digits, spaces, dots, slashes, dashes or underscores'),
  // FR-PAY-01: named, so the refusal points at the field instead of the whole body.
  amount: z.never({ message: 'is worked out by the server; do not send it' }).optional(),
  })
  // What is paid for: one registration (Module 4), sponsorship (Module 8) or hostel stay (Module 9).
  .refine((b) => [b.registrationId, b.sponsorshipId, b.accommodationRequestId].filter((v) => v !== undefined).length === 1, {
    message: 'send exactly one of a registration ID, a sponsorship ID or an accommodation request ID',
    path: ['registrationId'],
  });

const rejectBody = z.strictObject({
  reason: z.string({ message: 'is required' }).trim().min(5, 'must be at least 5 characters').max(300, 'must be at most 300 characters'),
});

const paymentIdParams = z.object({ id: id('payment') });
const registrationIdParams = z.object({ id: id('registration') });

const listQuery = z.object({
  status: z.enum(Object.values(Payment.STATUS), { message: 'must be pending, verified, rejected or refund_pending' }).optional(),
  type: z.enum(['registration', 'sponsorship', 'accommodation'], { message: 'must be registration, sponsorship or accommodation' }).optional(),
  eventId: id('event').optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  page: z.coerce.number().int().min(1, 'must be 1 or more').default(1),
});

module.exports = { submitBody, rejectBody, paymentIdParams, registrationIdParams, listQuery, PAGE_SIZE: 25 };
