// FR-REG-06: every few minutes, unpaid registrations whose seat hold has ended
// become EXPIRED and their seats are freed. Started by server.js only, so tests
// run the expiry themselves.
class HoldExpiryJob {
  #registrationService;
  #intervalMs;
  #timer = null;
  #log;

  constructor({ registrationService, intervalMs = 5 * 60 * 1000, log = console }) {
    this.#registrationService = registrationService;
    this.#intervalMs = intervalMs;
    this.#log = log;
  }

  // One pass; never throws, so a database hiccup cannot stop the timer.
  async runOnce() {
    try {
      const expired = await this.#registrationService.expireHolds();
      const total = expired.reduce((n, e) => n + e.expired, 0);
      if (total) this.#log.info(`[holds] expired ${total} unpaid registration(s) in ${expired.length} event(s)`);
      return expired;
    } catch (err) {
      this.#log.error('[holds] expiry run failed:', err.message);
      return [];
    }
  }

  start() {
    if (this.#timer) return;
    this.runOnce();
    this.#timer = setInterval(() => this.runOnce(), this.#intervalMs);
    this.#timer.unref?.(); // never keeps the process alive on its own
  }

  stop() {
    clearInterval(this.#timer);
    this.#timer = null;
  }
}

module.exports = HoldExpiryJob;
