const SponsorshipPackage = require('./SponsorshipPackage');
const { ValidationError } = require('../../errors');

const gold = (taken = null) => new SponsorshipPackage({ id: 2, name: 'Gold', rank: 2, price: '250000.00', maxSponsors: 2, benefits: ['Logo on the event page', 'Stall'], taken });

test('slots left count per event; without an event every slot is open', () => {
  expect(gold().slotsLeft()).toBe(2);
  expect(gold(1).toJSON()).toMatchObject({ price: 250000, slotsLeft: 1, soldOut: false });
  expect(gold(2).isSoldOut()).toBe(true);
  expect(gold(5).slotsLeft()).toBe(0); // slots lowered below those sold: none left, none removed
});

test('FR-SPN-01: the Admin edits price, slots and benefits', () => {
  const pkg = gold();
  expect(pkg.applyChanges({ price: 300000, maxSponsors: 3, benefits: ['  Logo  ', '', 'Stall', '3 posts'] })).toEqual({ price: 300000, maxSponsors: 3, benefits: ['Logo', 'Stall', '3 posts'] });
  expect(pkg.toJSON().price).toBe(300000);
});

test.each([
  [{ price: -1 }, 'price'],
  [{ price: 10000001 }, 'price'],
  [{ maxSponsors: 0 }, 'maxSponsors'],
  [{ maxSponsors: 2.5 }, 'maxSponsors'],
  [{ benefits: [] }, 'benefits'],
  [{ benefits: ['x'] }, 'benefits'],
  [{ benefits: ['Logo', 'logo'] }, 'benefits'],
  [{ benefits: Array.from({ length: 11 }, (_, i) => `Benefit ${i}`) }, 'benefits'],
])('a bad edit %j is refused on %s', (changes, field) => {
  try {
    gold().applyChanges(changes);
    throw new Error('not refused');
  } catch (err) {
    expect(err).toBeInstanceOf(ValidationError);
    expect(err.details.field).toBe(field);
  }
});

test('a free package (Media Partner) knows it is free', () => {
  expect(new SponsorshipPackage({ id: 5, name: 'Media Partner', rank: 5, price: '0.00', maxSponsors: 3, benefits: ['Logo'] }).isFree()).toBe(true);
  expect(gold().isFree()).toBe(false);
});
