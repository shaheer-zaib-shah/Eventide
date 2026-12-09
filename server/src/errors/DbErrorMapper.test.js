// Error class tests (Module 1), beside the file they test.

const {
  ValidationError,
  ConflictError,
  RuleViolationError,
  ServiceUnavailableError,
} = require('./index');

const DbErrorMapper = require('./DbErrorMapper');

describe('DbErrorMapper', () => {
  const pgError = (code, extra = {}) => Object.assign(new Error('raw sql message'), { code, ...extra });
  test.each([
    ['23505', ConflictError],
    ['23P01', ConflictError],
    ['23503', ValidationError],
    ['23502', ValidationError],
    ['22P02', ValidationError],
    ['23514', RuleViolationError],
    ['08006', ServiceUnavailableError],
    ['53300', ServiceUnavailableError],
    ['ECONNREFUSED', ServiceUnavailableError],
  ])('maps %s to %p', (code, ErrorClass) => {
    expect(DbErrorMapper.map(pgError(code))).toBeInstanceOf(ErrorClass);
  });
  test('never exposes the raw SQL message', () => {
    expect(DbErrorMapper.map(pgError('23505')).message).not.toContain('raw sql');
  });
  test('uses the friendly message registered for a named constraint', () => {
    const mapped = DbErrorMapper.map(pgError('23514', { constraint: 'app_settings_hold_range' }));
    expect(mapped.message).toBe('Seat-hold time must be between 1 and 168 hours.');
    expect(mapped.details).toEqual({ constraint: 'app_settings_hold_range' });
  });
  test('returns null for an unknown database error (becomes a 500)', () => {
    expect(DbErrorMapper.map(pgError('XX000'))).toBeNull();
  });
  test('recognises database errors and ignores ordinary ones', () => {
    expect(DbErrorMapper.isDatabaseError(pgError('23505'))).toBe(true);
    expect(DbErrorMapper.isDatabaseError(new TypeError('bug'))).toBe(false);
    expect(DbErrorMapper.isDatabaseError(pgError('ERR_SOMETHING_LONG'))).toBe(false);
  });
});

