// Middleware tests (Module 1), beside the file they test.

const { rateLimit, SlidingWindowLimiter } = require('./rateLimit');

const { RateLimitError } = require('../errors');

// Runs a middleware with a fake request and returns what it passed to next().
function run(middleware, req) {
  let passed;
  const res = { setHeader: jest.fn() };
  middleware(req, res, (err) => {
    passed = err;
  });
  return { passed, res };
}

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

