const { z } = require('zod');
const validate = require('../../src/middleware/validate');
const { rateLimit, SlidingWindowLimiter } = require('../../src/middleware/rateLimit');
const { ValidationError, RateLimitError } = require('../../src/errors');

// Runs a middleware with a fake request and returns what it passed to next().
function run(middleware, req) {
  let passed;
  const res = { setHeader: jest.fn() };
  middleware(req, res, (err) => {
    passed = err;
  });
  return { passed, res };
}

describe('validate()', () => {
  const schema = {
    body: z.object({
      email: z.string().trim().email('must be a valid e-mail'),
      age: z.coerce.number().int().min(18, 'must be at least 18'),
    }),
  };

  test('passes valid input on, trimmed and converted', () => {
    const req = { body: { email: '  a@b.pk ', age: '20' } };
    const { passed } = run(validate(schema), req);
    expect(passed).toBeUndefined();
    expect(req.body).toEqual({ email: 'a@b.pk', age: 20 });
  });

  test('one bad field -> ValidationError naming the field', () => {
    const { passed } = run(validate(schema), { body: { email: 'nope', age: 20 } });
    expect(passed).toBeInstanceOf(ValidationError);
    expect(passed.message).toBe('email: must be a valid e-mail');
    expect(passed.details).toEqual({ field: 'email', fields: { email: 'must be a valid e-mail' } });
  });

  test('several bad fields -> every field message listed', () => {
    const { passed } = run(validate(schema), { body: { email: 'nope', age: 5 } });
    expect(passed.message).toBe('Some fields are invalid.');
    expect(Object.keys(passed.details.fields)).toEqual(['email', 'age']);
  });

  test('missing body is treated as empty, not a crash', () => {
    const { passed } = run(validate(schema), {});
    expect(passed).toBeInstanceOf(ValidationError);
  });

  test('parsed query is kept on req.validatedQuery', () => {
    const req = { query: { page: '2' } };
    run(validate({ query: z.object({ page: z.coerce.number() }) }), req);
    expect(req.validatedQuery).toEqual({ page: 2 });
  });
});

describe('SlidingWindowLimiter', () => {
  test('allows up to the limit inside the window, then refuses', () => {
    const limiter = new SlidingWindowLimiter({ limit: 5, windowMs: 10_000 });
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i += 1) expect(limiter.hit('u1', t0 + i * 100)).toBe(0);
    expect(limiter.hit('u1', t0 + 600)).toBeGreaterThan(0); // 6th in 10 s (FR-CHAT-07 shape)
  });

  test('frees a slot once the oldest hit leaves the window', () => {
    const limiter = new SlidingWindowLimiter({ limit: 2, windowMs: 1000 });
    limiter.hit('k', 0);
    limiter.hit('k', 500);
    expect(limiter.hit('k', 900)).toBe(100); // oldest (t=0) frees at t=1000
    expect(limiter.hit('k', 1000)).toBe(0);
  });

  test('keys are counted separately', () => {
    const limiter = new SlidingWindowLimiter({ limit: 1, windowMs: 1000 });
    expect(limiter.hit('a', 0)).toBe(0);
    expect(limiter.hit('b', 0)).toBe(0);
    expect(limiter.hit('a', 1)).toBeGreaterThan(0);
  });
});

describe('rateLimit() middleware', () => {
  test('passes RateLimitError with Retry-After when over the limit', () => {
    const mw = rateLimit({ limit: 1, windowMs: 10_000, keyFn: () => 'same', message: 'You are sending messages too fast.' });
    expect(run(mw, {}).passed).toBeUndefined();
    const { passed, res } = run(mw, {});
    expect(passed).toBeInstanceOf(RateLimitError);
    expect(passed.message).toBe('You are sending messages too fast.');
    expect(res.setHeader).toHaveBeenCalledWith('Retry-After', expect.any(Number));
  });
});
