// Error class tests (Module 1), beside the file they test.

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
} = require('./index');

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

