const {
  AppError,
  ValidationError,
  AuthError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  RuleViolationError,
  RateLimitError,
  ServiceUnavailableError,
} = require('../../src/errors');
const DbErrorMapper = require('../../src/errors/DbErrorMapper');

describe('AppError hierarchy', () => {
  test.each([
    [ValidationError, 400, 'VALIDATION_FAILED'],
    [AuthError, 401, 'AUTH_FAILED'],
    [ForbiddenError, 403, 'FORBIDDEN'],
    [NotFoundError, 404, 'NOT_FOUND'],
    [ConflictError, 409, 'CONFLICT'],
    [RuleViolationError, 422, 'RULE_VIOLATION'],
    [RateLimitError, 429, 'TOO_MANY_REQUESTS'],
    [ServiceUnavailableError, 503, 'SERVICE_UNAVAILABLE'],
  ])('%p carries status %i and code %s', (ErrorClass, status, code) => {
    const err = new ErrorClass('msg');
    expect(err).toBeInstanceOf(AppError);
    expect(err).toBeInstanceOf(Error);
    expect(err.statusCode).toBe(status);
    expect(err.code).toBe(code);
    expect(err.name).toBe(ErrorClass.name);
  });

  test('toResponse() builds the SDS 7.3 error body', () => {
    const err = new ConflictError('Lab 01 is booked 09:00–12:00 by Speed Programming.', { field: 'startsAt' });
    expect(err.toResponse('b7f2c1')).toEqual({
      error: {
        code: 'CONFLICT',
        message: 'Lab 01 is booked 09:00–12:00 by Speed Programming.',
        details: { field: 'startsAt' },
        requestId: 'b7f2c1',
      },
    });
  });

  test('toResponse() leaves out empty details', () => {
    expect(new NotFoundError('Event not found.').toResponse('x')).toEqual({
      error: { code: 'NOT_FOUND', message: 'Event not found.', requestId: 'x' },
    });
  });

  test('status and code cannot be changed from outside', () => {
    const err = new ForbiddenError();
    err.statusCode = 200; // getter only: ignored (would throw in strict mode)
    err.code = 'OK';
    expect(err.statusCode).toBe(403);
    expect(err.code).toBe('FORBIDDEN');
  });
});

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
    const mapped = DbErrorMapper.map(pgError('23514', { constraint: 'app_settings_dates_order' }));
    expect(mapped.message).toBe('The convention must end on or after its start date.');
    expect(mapped.details).toEqual({ constraint: 'app_settings_dates_order' });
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
