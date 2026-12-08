// Sliding-window rate limiter kept in memory (one server instance, SRS C-06).
// Map<key, number[]> holds the timestamps of recent hits per key; old ones are
// dropped on every check, the rest are counted (SDS 3.4).
const { RateLimitError } = require('../errors');

class SlidingWindowLimiter {
  #limit;
  #windowMs;
  #hits = new Map();

  constructor({ limit, windowMs }) {
    this.#limit = limit;
    this.#windowMs = windowMs;
  }

  // Records a hit for key. Returns 0 if allowed, otherwise ms until the next slot frees.
  hit(key, now = Date.now()) {
    const recent = (this.#hits.get(key) || []).filter((t) => now - t < this.#windowMs);
    if (recent.length >= this.#limit) {
      this.#hits.set(key, recent);
      return this.#windowMs - (now - recent[0]);
    }
    recent.push(now);
    this.#hits.set(key, recent);
    return 0;
  }

  reset() {
    this.#hits.clear();
  }
}

// Express middleware: keyFn(req) picks what is limited (user, IP, user+event, ...).
function rateLimit({ limit, windowMs, keyFn = (req) => req.ip, message }) {
  const limiter = new SlidingWindowLimiter({ limit, windowMs });
  function limitRequests(req, res, next) {
    const waitMs = limiter.hit(keyFn(req));
    if (waitMs > 0) {
      res.setHeader('Retry-After', Math.ceil(waitMs / 1000));
      return next(new RateLimitError(message, { retryAfterSeconds: Math.ceil(waitMs / 1000) }));
    }
    return next();
  }
  limitRequests.limiter = limiter;
  return limitRequests;
}

module.exports = { rateLimit, SlidingWindowLimiter };
