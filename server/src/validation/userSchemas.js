// Request shapes for Module 1 (FR-UM-01..08). The validate() middleware turns
// any failure into a 400 with one message per field.
const { z } = require('zod');

const fullName = z.string().trim().min(2, 'must be at least 2 characters').max(100, 'must be at most 100 characters');
const email = z.string().trim().toLowerCase().max(120, 'must be at most 120 characters').email('must be a valid e-mail address');
// FR-UM-02: at least 8 characters with a letter and a digit (bcrypt reads at most 72 bytes).
const password = z
  .string()
  .min(8, 'must be at least 8 characters')
  .max(72, 'must be at most 72 characters')
  .regex(/[A-Za-z]/, 'must contain at least one letter')
  .regex(/[0-9]/, 'must contain at least one digit');
const phone = z.string().trim().regex(/^\+?[0-9][0-9 -]{6,18}$/, 'must be a phone number like 0300-1234567');
const university = z.string().trim().min(2, 'must be at least 2 characters').max(120, 'must be at most 120 characters');
const companyName = z.string().trim().min(2, 'must be at least 2 characters').max(120, 'must be at most 120 characters');
const gender = z.enum(['male', 'female'], { message: 'must be male or female' });

// Fields each role must give; checked after the role itself is known.
function requireFields(data, ctx, fields) {
  for (const field of fields) {
    if (data[field] === undefined) ctx.addIssue({ code: 'custom', path: [field], message: 'is required' });
  }
}

const signupBody = z
  .object({
    role: z.enum(['participant', 'sponsor'], { message: 'You can only sign up as a Participant or Sponsor.' }),
    fullName,
    email,
    password,
    gender: gender.optional(),
    university: university.optional(),
    phone: phone.optional(),
    companyName: companyName.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.role === 'participant') requireFields(data, ctx, ['gender', 'university', 'phone']);
    if (data.role === 'sponsor') requireFields(data, ctx, ['companyName']);
  })
  .transform((data) =>
    data.role === 'participant'
      ? { ...data, companyName: undefined }
      : { ...data, gender: undefined, university: undefined }
  );

const loginBody = z.object({
  email: z.string().trim().min(1, 'is required'),
  password: z.string().min(1, 'is required'),
});

const createStaffBody = z.object({
  role: z.enum(['organizer', 'judge'], { message: 'must be organizer or judge' }),
  fullName,
  email,
  password,
  phone: phone.optional(),
});

const updateProfileBody = z
  .strictObject({
    fullName: fullName.optional(),
    phone: phone.optional(),
    university: university.optional(),
    companyName: companyName.optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), { message: 'Give at least one field to change.' });

const changePasswordBody = z.object({
  currentPassword: z.string().min(1, 'is required'),
  newPassword: password,
});

const listUsersQuery = z.object({
  q: z.string().trim().max(100).optional(),
  role: z.enum(['admin', 'organizer', 'participant', 'judge', 'sponsor']).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const userIdParams = z.object({
  id: z.coerce.number().int().positive('must be a user ID'),
});

const setStatusBody = z.object({
  isActive: z.boolean({ message: 'must be true or false' }),
});

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date like 2027-03-01');

const updateConventionBody = z.object({
  name: z.string().trim().min(2, 'must be at least 2 characters').max(100),
  startsOn: isoDate,
  endsOn: isoDate,
  seatHoldHours: z.number().int().min(1, 'must be at least 1 hour').max(168, 'must be at most 168 hours'),
});

module.exports = {
  signupBody,
  loginBody,
  createStaffBody,
  updateProfileBody,
  changePasswordBody,
  listUsersQuery,
  userIdParams,
  setStatusBody,
  updateConventionBody,
};
