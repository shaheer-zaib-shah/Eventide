// A sponsorship tier (FR-SPN-01): price, benefits and how many sponsors one
// event can have on it. The Admin edits it; a new price applies to new
// sponsorships only (each sponsorship keeps the price its sponsor accepted).
const { ValidationError } = require('../../errors');

const LIMITS = Object.freeze({ maxPrice: 10000000, maxSlots: 20, maxBenefits: 10, benefitLength: [2, 120] });

class SponsorshipPackage {
  #id;
  #name;
  #rank;
  #price;
  #maxSponsors;
  #benefits;
  #taken;

  // taken: how many live sponsorships an event already has on it (null = no event chosen)
  constructor({ id, name, rank, price, maxSponsors, benefits, taken = null }) {
    this.#id = id;
    this.#name = name;
    this.#rank = rank;
    this.#price = Number(price);
    this.#maxSponsors = maxSponsors;
    this.#benefits = [...benefits];
    this.#taken = taken;
  }

  get id() {
    return this.#id;
  }

  get name() {
    return this.#name;
  }

  get price() {
    return this.#price;
  }

  get benefits() {
    return [...this.#benefits];
  }

  isFree() {
    return this.#price === 0;
  }

  slotsLeft() {
    return this.#taken === null ? this.#maxSponsors : Math.max(0, this.#maxSponsors - this.#taken);
  }

  isSoldOut() {
    return this.slotsLeft() === 0;
  }

  /**
   * FR-SPN-01: checks and applies the Admin's edits; returns the new values.
   * @param {{ price?: number, maxSponsors?: number, benefits?: string[] }} changes
   */
  applyChanges({ price, maxSponsors, benefits }) {
    if (price !== undefined) {
      if (!Number.isFinite(price) || price < 0 || price > LIMITS.maxPrice) {
        throw new ValidationError(`price: must be between 0 and ${LIMITS.maxPrice}`, { field: 'price' });
      }
      this.#price = Math.round(price * 100) / 100;
    }
    if (maxSponsors !== undefined) {
      if (!Number.isInteger(maxSponsors) || maxSponsors < 1 || maxSponsors > LIMITS.maxSlots) {
        throw new ValidationError(`maxSponsors: must be a whole number from 1 to ${LIMITS.maxSlots}`, { field: 'maxSponsors' });
      }
      this.#maxSponsors = maxSponsors;
    }
    if (benefits !== undefined) this.#benefits = SponsorshipPackage.cleanBenefits(benefits);
    return { price: this.#price, maxSponsors: this.#maxSponsors, benefits: [...this.#benefits] };
  }

  // Trimmed, blank lines dropped, 1 to 10 of 2 to 120 characters, no repeats.
  static cleanBenefits(raw) {
    const [min, max] = LIMITS.benefitLength;
    const list = (raw ?? []).map((b) => String(b).trim()).filter(Boolean);
    if (list.length < 1 || list.length > LIMITS.maxBenefits) {
      throw new ValidationError(`benefits: list 1 to ${LIMITS.maxBenefits} benefits`, { field: 'benefits' });
    }
    const bad = list.find((b) => b.length < min || b.length > max);
    if (bad) throw new ValidationError(`benefits: each benefit must be ${min} to ${max} characters`, { field: 'benefits' });
    if (new Set(list.map((b) => b.toLowerCase())).size !== list.length) {
      throw new ValidationError('benefits: each benefit must be different', { field: 'benefits' });
    }
    return list;
  }

  toJSON() {
    return {
      id: this.#id,
      name: this.#name,
      rank: this.#rank,
      price: this.#price,
      maxSponsors: this.#maxSponsors,
      benefits: [...this.#benefits],
      slotsLeft: this.slotsLeft(),
      soldOut: this.isSoldOut(),
    };
  }
}

SponsorshipPackage.LIMITS = LIMITS;

module.exports = SponsorshipPackage;
