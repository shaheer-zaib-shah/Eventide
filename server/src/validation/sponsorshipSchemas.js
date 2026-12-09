// Request shapes for Module 8 (sponsorship).
const { z } = require('zod');
const SponsorshipPackage = require('../models/sponsorship/SponsorshipPackage');

const id = (what) => z.coerce.number({ message: `must be a ${what} ID` }).int(`must be a ${what} ID`).positive(`must be a ${what} ID`);
const L = SponsorshipPackage.LIMITS;

const idParams = z.object({ id: id('record') });

const packagesQuery = z.object({ eventId: id('event').optional() });

// FR-SPN-02: the terms box must be ticked (UC-15 2b: otherwise 400).
const chooseBody = z.strictObject({
  eventId: id('event'),
  packageId: id('package'),
  acceptTerms: z.literal(true, { message: 'accept the contract terms to continue' }),
});

// FR-SPN-01: any of the three; the model checks the benefit list itself.
const packageBody = z
  .strictObject({
    price: z.number({ message: 'must be a number' }).min(0, 'cannot be negative').max(L.maxPrice, `must be at most ${L.maxPrice}`).optional(),
    maxSponsors: z.number({ message: 'must be a number' }).int('must be a whole number').min(1, 'must be at least 1').max(L.maxSlots, `must be at most ${L.maxSlots}`).optional(),
    benefits: z.array(z.string({ message: 'must be text' }), { message: 'must be a list of benefits' }).max(L.maxBenefits * 2, 'too many lines').optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'send price, maxSponsors or benefits' });

const listQuery = z.object({
  eventId: id('event').optional(),
  status: z.enum(['pending_payment', 'active', 'cancelled'], { message: 'must be pending_payment, active or cancelled' }).optional(),
});

const deliverableBody = z.strictObject({
  status: z.enum(['pending', 'in_progress', 'delivered'], { message: 'must be pending, in_progress or delivered' }),
});

module.exports = { idParams, packagesQuery, chooseBody, packageBody, listQuery, deliverableBody };
