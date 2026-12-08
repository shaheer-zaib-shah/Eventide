// Request shapes for Module 3 (registration).
const { z } = require('zod');

const id = (what) => z.coerce.number({ message: `must be a ${what} ID` }).int(`must be a ${what} ID`).positive(`must be a ${what} ID`);

// Team members are given by e-mail (FR-REG-02); the leader is the caller.
const registerBody = z.strictObject({
  teamName: z.string().trim().min(2, 'must be at least 2 characters').max(60, 'must be at most 60 characters').optional(),
  memberEmails: z
    .array(z.string().trim().toLowerCase().max(120, 'must be at most 120 characters').email('must be a valid e-mail address'), {
      message: 'must be a list of e-mails',
    })
    .max(9, 'at most 9 members besides the leader')
    .optional(),
});

const eventIdParams = z.object({ id: id('event') });
const registrationIdParams = z.object({ id: id('registration') });

const eventRegistrationsQuery = z.object({
  status: z
    .enum(['pending_payment', 'confirmed', 'cancelled', 'expired'], {
      message: 'must be pending_payment, confirmed, cancelled or expired',
    })
    .optional(),
});

module.exports = { registerBody, eventIdParams, registrationIdParams, eventRegistrationsQuery };
