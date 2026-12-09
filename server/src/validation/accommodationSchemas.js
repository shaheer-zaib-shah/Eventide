// Request shapes for Module 9 (accommodation).
const { z } = require('zod');

const id = (what) => z.coerce.number({ message: `must be a ${what} ID` }).int(`must be a ${what} ID`).positive(`must be a ${what} ID`);
const date = z.string({ message: 'is required' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date (YYYY-MM-DD)').refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d), 'must be a real date');
const roomType = z.enum(['single', 'double', 'dormitory'], { message: 'must be single, double or dormitory' });
const price = z.number({ message: 'must be a number' }).min(0, 'cannot be negative').max(100000, 'must be at most 100,000');

const idParams = z.object({ id: id('record') });

// FR-ACC-01: the service checks the dates against the confirmed events.
const requestBody = z.strictObject({ roomType, checkIn: date, checkOut: date });

const requestsQuery = z.object({
  status: z.enum(['pending_payment', 'waitlisted', 'allocated', 'checked_in', 'checked_out', 'cancelled'], { message: 'is not a request status' }).optional(),
  roomType: roomType.optional(),
});

const allocateBody = z.strictObject({ roomId: id('room') });

const roomBody = z.strictObject({
  name: z.string({ message: 'is required' }).trim().min(1, 'is required').max(20, 'must be at most 20 characters'),
  type: roomType,
  gender: z.enum(['male', 'female'], { message: 'must be male or female' }),
  capacity: z.number({ message: 'must be a number' }).int('must be a whole number').optional(),
});

const roomChangesBody = z
  .strictObject({
    name: z.string({ message: 'must be text' }).trim().min(1, 'is required').max(20, 'must be at most 20 characters').optional(),
    capacity: z.number({ message: 'must be a number' }).int('must be a whole number').optional(),
    isActive: z.boolean({ message: 'must be true or false' }).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'send name, capacity or isActive' });

const hostelBody = z
  .strictObject({
    prices: z.strictObject({ single: price.optional(), double: price.optional(), dormitory: price.optional() }).optional(),
    paymentDetails: z.string({ message: 'must be text' }).max(500, 'must be at most 500 characters').optional(),
  })
  .refine((b) => b.prices !== undefined || b.paymentDetails !== undefined, { message: 'send prices or paymentDetails' });

module.exports = { idParams, requestBody, requestsQuery, allocateBody, roomBody, roomChangesBody, hostelBody };
