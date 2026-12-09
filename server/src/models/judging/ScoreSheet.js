// One judge's marks for one entry in one round (FR-JDG-03, FR-JDG-04).
// Every criterion needs a mark from 0 to its maximum with at most 2 decimals;
// the judge's total is sum(marks / max marks * weight) / 10, giving 0..10.
const { ValidationError } = require('../../errors');

const TWO_DECIMALS = /^\d+(\.\d{1,2})?$/;

class ScoreSheet {
  #criteria; // Criterion[]
  #marks; // Map<criterionId, number>
  #feedback;

  /**
   * @param {{ criteria: import('../events/EventRound').Criterion[], marks: Record<string, number>, feedback?: string }} data
   */
  constructor({ criteria, marks, feedback = '' }) {
    this.#criteria = criteria;
    this.#marks = ScoreSheet.#check(criteria, marks ?? {});
    this.#feedback = (feedback ?? '').trim();
  }

  // A mark per criterion, each within 0..max; the error names the criterion (UC-08 3a).
  static #check(criteria, given) {
    const known = new Set(criteria.map((c) => String(c.id)));
    for (const key of Object.keys(given)) {
      if (!known.has(String(key))) throw new ValidationError('marks: a criterion does not belong to this round', { field: 'marks' });
    }
    const marks = new Map();
    for (const c of criteria) {
      const value = given[c.id] ?? given[String(c.id)];
      if (value === undefined || value === null || value === '') {
        throw new ValidationError(`${c.name}: enter a mark`, { field: `marks.${c.id}`, criterion: c.name });
      }
      const mark = Number(value);
      if (!Number.isFinite(mark) || mark < 0 || mark > c.maxMarks) {
        throw new ValidationError(`${c.name}: marks must be between 0 and ${c.maxMarks}`, { field: `marks.${c.id}`, criterion: c.name });
      }
      if (!TWO_DECIMALS.test(String(value))) {
        throw new ValidationError(`${c.name}: use at most 2 decimals`, { field: `marks.${c.id}`, criterion: c.name });
      }
      marks.set(c.id, mark);
    }
    return marks;
  }

  // Weighted total out of 10, kept to 4 decimals (the round score is rounded to 2).
  static totalOf(criteria, marks) {
    const sum = criteria.reduce((acc, c) => acc + (marks.get(c.id) / c.maxMarks) * c.weight, 0);
    return Math.round((sum / 10) * 10000) / 10000;
  }

  total() {
    return ScoreSheet.totalOf(this.#criteria, this.#marks);
  }

  get feedback() {
    return this.#feedback;
  }

  // [{ criterionId, marks }] in criterion order, for saving.
  entries() {
    return this.#criteria.map((c) => ({ criterionId: c.id, marks: this.#marks.get(c.id) }));
  }
}

module.exports = ScoreSheet;
