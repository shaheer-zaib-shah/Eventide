// Request shapes for Module 2 (FR-EV-01..10). Field rules that need only the
// request itself live here (400); rules that need the database — clashes,
// capacity, ownership, status — live in the services (409 / 422 / 403).
const { z } = require('zod');

const CATEGORIES = ['tech', 'business', 'gaming', 'general'];
const VENUE_TYPES = ['hall', 'auditorium', 'lab', 'classroom', 'outdoor'];
const MAX_TEAM_SIZE = 10;

const id = (what) => z.coerce.number({ message: `must be a ${what} ID` }).int(`must be a ${what} ID`).positive(`must be a ${what} ID`);
const text = (min, max) =>
  z.string().trim().min(min, `must be at least ${min} character${min === 1 ? '' : 's'}`).max(max, `must be at most ${max} characters`);
// ISO 8601 with a time zone, e.g. 2027-03-12T09:00:00+05:00 or ...Z.
const dateTime = z.iso.datetime({ offset: true, message: 'must be a date and time' });
const money = (max) =>
  z
    .number({ message: 'must be a number' })
    .min(0, 'cannot be negative')
    .max(max, `must be at most ${max}`)
    .transform((n) => Math.round(n * 100) / 100);
const teamSize = z
  .number({ message: 'must be a whole number' })
  .int('must be a whole number')
  .min(2, 'must be at least 2')
  .max(MAX_TEAM_SIZE, `must be at most ${MAX_TEAM_SIZE}`);

// ---- venues (Admin, FR-EV-08) ---------------------------------------------------

const venueFields = {
  name: text(2, 60),
  type: z.enum(VENUE_TYPES, { message: `must be one of ${VENUE_TYPES.join(', ')}` }),
  capacity: z.number({ message: 'must be a number' }).int('must be a whole number').min(1, 'must be at least 1').max(100000, 'must be at most 100000'),
  location: text(2, 120),
  facilities: z.array(text(1, 40), { message: 'must be a list' }).max(20, 'at most 20 facilities').default([]),
};

const createVenueBody = z.strictObject(venueFields);

const updateVenueBody = z
  .strictObject({
    name: venueFields.name.optional(),
    type: venueFields.type.optional(),
    capacity: venueFields.capacity.optional(),
    location: venueFields.location.optional(),
    facilities: z.array(text(1, 40)).max(20, 'at most 20 facilities').optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), { message: 'Give at least one field to change.' });

const venueIdParams = z.object({ id: id('venue') });

const listVenuesQuery = z.object({ includeArchived: z.enum(['true', 'false']).optional() });

const scheduleQuery = z.object({
  date: z.iso.date({ message: 'must be a date like 2027-03-12' }),
});

// ---- events ------------------------------------------------------------------------

function checkTimes(data, ctx, { requireFuture }) {
  if (data.startsAt && data.endsAt && new Date(data.endsAt) <= new Date(data.startsAt)) {
    ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'must be after the start time' });
  }
  if (requireFuture && data.startsAt && new Date(data.startsAt) <= new Date()) {
    ctx.addIssue({ code: 'custom', path: ['startsAt'], message: 'must be in the future' });
  }
}

// FR-EV-02: team events need 2 <= min <= max <= 10; individual events have no team sizes.
function checkTeamSizes(data, ctx) {
  if (data.type === 'team') {
    for (const field of ['minTeamSize', 'maxTeamSize']) {
      if (data[field] === undefined) ctx.addIssue({ code: 'custom', path: [field], message: 'is required for team events' });
    }
    if (data.minTeamSize !== undefined && data.maxTeamSize !== undefined && data.minTeamSize > data.maxTeamSize) {
      ctx.addIssue({ code: 'custom', path: ['maxTeamSize'], message: 'must be at least the minimum team size' });
    }
  }
}

const eventFields = {
  title: text(3, 120),
  category: z.enum(CATEGORIES, { message: `must be one of ${CATEGORIES.join(', ')}` }),
  description: z.string().trim().max(5000, 'must be at most 5000 characters').default(''),
  rules: z.string().trim().max(5000, 'must be at most 5000 characters').default(''),
  type: z.enum(['individual', 'team'], { message: 'must be individual or team' }),
  minTeamSize: teamSize.optional(),
  maxTeamSize: teamSize.optional(),
  maxEntries: z.number({ message: 'must be a number' }).int('must be a whole number').min(1, 'must be at least 1').max(100000, 'must be at most 100000'),
  fee: money(1_000_000).default(0),
  prizePool: money(100_000_000).default(0),
  // Module 4: where participants send the fee (accounts the organizer will check).
  paymentDetails: z.string().trim().max(500, 'must be at most 500 characters').default(''),
  startsAt: dateTime,
  endsAt: dateTime,
};

// FR-EV-01: event details plus the venue of its first round ("Main").
const createEventBody = z
  .strictObject({ ...eventFields, venueId: id('venue') })
  .superRefine((data, ctx) => {
    checkTimes(data, ctx, { requireFuture: true });
    checkTeamSizes(data, ctx);
  })
  .transform((data) =>
    data.type === 'team' ? data : { ...data, minTeamSize: undefined, maxTeamSize: undefined }
  );

// FR-EV-06: partial edit. Rules that need the stored event run in EventService.
const updateEventBody = z
  .strictObject({
    title: eventFields.title.optional(),
    category: eventFields.category.optional(),
    description: z.string().trim().max(5000, 'must be at most 5000 characters').optional(),
    rules: z.string().trim().max(5000, 'must be at most 5000 characters').optional(),
    type: eventFields.type.optional(),
    minTeamSize: teamSize.nullable().optional(),
    maxTeamSize: teamSize.nullable().optional(),
    maxEntries: eventFields.maxEntries.optional(),
    fee: money(1_000_000).optional(),
    prizePool: money(100_000_000).optional(),
    paymentDetails: z.string().trim().max(500, 'must be at most 500 characters').optional(),
    startsAt: dateTime.optional(),
    endsAt: dateTime.optional(),
  })
  .superRefine((data, ctx) => checkTimes(data, ctx, { requireFuture: false }))
  .refine((d) => Object.values(d).some((v) => v !== undefined), { message: 'Give at least one field to change.' });

const eventIdParams = z.object({ id: id('event') });
const roundParams = z.object({ id: id('event'), roundId: id('round') });

const browseQuery = z.object({
  category: z.enum(CATEGORIES, { message: `must be one of ${CATEGORIES.join(', ')}` }).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
});

const statusBody = z.strictObject({
  status: z.enum(['published', 'ongoing', 'completed', 'cancelled'], {
    message: 'must be published, ongoing, completed or cancelled',
  }),
});

// ---- rounds and criteria (FR-EV-05) ------------------------------------------------

const criterion = z.strictObject({
  name: text(1, 60),
  maxMarks: z.number({ message: 'must be a number' }).positive('must be more than 0').max(1000, 'must be at most 1000'),
  weight: z.number({ message: 'must be a number' }).positive('must be more than 0').max(100, 'must be at most 100'),
});

const criteriaList = z
  .array(criterion, { message: 'must be a list' })
  .min(1, 'add at least one criterion')
  .max(10, 'at most 10 criteria')
  .superRefine((list, ctx) => {
    const seen = new Set();
    list.forEach((c, i) => {
      const key = c.name.toLowerCase();
      if (seen.has(key)) ctx.addIssue({ code: 'custom', path: [i, 'name'], message: 'is used twice' });
      seen.add(key);
    });
  });

const createRoundBody = z
  .strictObject({
    name: text(1, 60),
    venueId: id('venue'),
    startsAt: dateTime,
    endsAt: dateTime,
    criteria: criteriaList.optional(),
  })
  .superRefine((data, ctx) => checkTimes(data, ctx, { requireFuture: false }));

const updateRoundBody = z
  .strictObject({
    name: text(1, 60).optional(),
    venueId: id('venue').optional(),
    startsAt: dateTime.optional(),
    endsAt: dateTime.optional(),
  })
  .superRefine((data, ctx) => checkTimes(data, ctx, { requireFuture: false }))
  .refine((d) => Object.values(d).some((v) => v !== undefined), { message: 'Give at least one field to change.' });

const criteriaBody = z.strictObject({ criteria: criteriaList });

module.exports = {
  MAX_TEAM_SIZE,
  createVenueBody,
  updateVenueBody,
  venueIdParams,
  listVenuesQuery,
  scheduleQuery,
  createEventBody,
  updateEventBody,
  eventIdParams,
  roundParams,
  browseQuery,
  statusBody,
  createRoundBody,
  updateRoundBody,
  criteriaBody,
};
