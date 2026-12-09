import { describe, expect, test } from 'vitest';
import { benefitsFromText, priceText, slotsText, takesSponsors } from './sponsorFormat';

describe('sponsorFormat', () => {
  test('one benefit per line, blanks dropped', () => {
    expect(benefitsFromText('  Logo on site \n\nStall\n  ')).toEqual(['Logo on site', 'Stall']);
  });

  test('slots and price wording', () => {
    expect(slotsText({ soldOut: true, slotsLeft: 0, maxSponsors: 1 })).toBe('Sold out');
    expect(slotsText({ soldOut: false, slotsLeft: 1, maxSponsors: 2 })).toBe('1 of 2 left');
    expect(priceText(0, String)).toBe('Free (in kind)');
    expect(priceText(250000, (n) => `PKR ${n}`)).toBe('PKR 250000');
  });

  test('only published or ongoing events take sponsors', () => {
    expect(['draft', 'published', 'ongoing', 'completed', 'cancelled'].filter((s) => takesSponsors({ status: s }))).toEqual(['published', 'ongoing']);
  });
});
