import { describe, expect, test } from 'vitest';
import { liveTotal, markProblem, score } from './judgingFormat';

const criteria = [
  { id: 1, name: 'Idea', maxMarks: 10, weight: 60 },
  { id: 2, name: 'Demo', maxMarks: 5, weight: 40 },
];

describe('judging helpers', () => {
  test('live total out of 10, or null until every mark is valid', () => {
    expect(liveTotal(criteria, { 1: '8', 2: '4' })).toBe(8);
    expect(liveTotal(criteria, { 1: '8' })).toBeNull();
    expect(liveTotal(criteria, { 1: '12', 2: '4' })).toBeNull();
  });

  test('mark problems and score text', () => {
    expect(markProblem(criteria[0], '12')).toBe('0 to 10');
    expect(markProblem(criteria[0], '8.555')).toBe('At most 2 decimals');
    expect(markProblem(criteria[0], '8.5')).toBeNull();
    expect(score(8.5)).toBe('8.50');
    expect(score(null)).toBe('Not scored');
  });
});
