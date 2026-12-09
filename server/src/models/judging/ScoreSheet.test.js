// ScoreSheet: mark checks and the weighted total (FR-JDG-03, FR-JDG-04).
const ScoreSheet = require('./ScoreSheet');
const { Criterion } = require('../events/EventRound');
const { ValidationError } = require('../../errors');

const criteria = [
  new Criterion({ id: 1, name: 'Innovation', maxMarks: 10, weight: 30 }),
  new Criterion({ id: 2, name: 'Technical depth', maxMarks: 10, weight: 40 }),
  new Criterion({ id: 3, name: 'Presentation', maxMarks: 5, weight: 30 }),
];

test('total = sum(marks / max * weight) / 10, out of 10', () => {
  const sheet = new ScoreSheet({ criteria, marks: { 1: 8.5, 2: 7, 3: 4 } });
  // (0.85*30 + 0.7*40 + 0.8*30) / 10 = (25.5 + 28 + 24) / 10 = 7.75
  expect(sheet.total()).toBe(7.75);
  expect(new ScoreSheet({ criteria, marks: { 1: 10, 2: 10, 3: 5 } }).total()).toBe(10);
  expect(new ScoreSheet({ criteria, marks: { 1: 0, 2: 0, 3: 0 } }).total()).toBe(0);
});

test('a mark above the maximum names the criterion (UC-08 3a)', () => {
  expect(() => new ScoreSheet({ criteria, marks: { 1: 12, 2: 7, 3: 4 } })).toThrow('Innovation: marks must be between 0 and 10');
  expect(() => new ScoreSheet({ criteria, marks: { 1: 8, 2: -1, 3: 4 } })).toThrow('Technical depth: marks must be between 0 and 10');
});

test('every criterion needs a mark; at most 2 decimals; no foreign criteria', () => {
  expect(() => new ScoreSheet({ criteria, marks: { 1: 8, 2: 7 } })).toThrow('Presentation: enter a mark');
  expect(() => new ScoreSheet({ criteria, marks: { 1: 8.555, 2: 7, 3: 4 } })).toThrow('Innovation: use at most 2 decimals');
  expect(() => new ScoreSheet({ criteria, marks: { 1: 8, 2: 7, 3: 4, 99: 1 } })).toThrow(ValidationError);
});

test('marks sent as text are accepted; feedback is trimmed; entries come in criterion order', () => {
  const sheet = new ScoreSheet({ criteria, marks: { 3: '4.5', 1: '8', 2: '7.25' }, feedback: '  Good demo  ' });
  expect(sheet.entries()).toEqual([
    { criterionId: 1, marks: 8 },
    { criterionId: 2, marks: 7.25 },
    { criterionId: 3, marks: 4.5 },
  ]);
  expect(sheet.feedback).toBe('Good demo');
});
