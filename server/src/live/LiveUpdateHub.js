// Server-sent events hub (SDS 3.4, FR-LIVE-01..04). Keeps a
// Map<channel, Set<Response>> of open streams and writes each published
// message to every subscriber of its channel. Channels:
//   event:{eventId}       seats left and status of an event (anyone)
//   leaderboard:{roundId} a round's leaderboard changed (anyone; the data itself is fetched through the API)
//   chat:{eventId}        a message was sent or removed (chat members)
//   user:{userId}         that user's notifications (only that user)
//   hostel:1              hostel rooms or stays changed (anyone; Module 9)
// Messages carry only what changed and its id; pages re-fetch through the
// normal, permission-checked API, so a stream never leaks data.
const HEARTBEAT_MS = 25_000;

class LiveUpdateHub {
  #channels = new Map();
  #heartbeat = null;
  #heartbeatMs;

  constructor({ heartbeatMs = HEARTBEAT_MS } = {}) {
    this.#heartbeatMs = heartbeatMs;
  }

  // Starts streaming to `res` on the given channels. Returns a function that unsubscribes.
  subscribe(res, channels) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(`retry: 3000\nevent: ready\ndata: ${JSON.stringify({ channels })}\n\n`);
    for (const channel of channels) {
      if (!this.#channels.has(channel)) this.#channels.set(channel, new Set());
      this.#channels.get(channel).add(res);
    }
    this.#startHeartbeat();
    let closed = false;
    const unsubscribe = () => {
      if (closed) return;
      closed = true;
      for (const channel of channels) {
        const set = this.#channels.get(channel);
        if (!set) continue;
        set.delete(res);
        if (set.size === 0) this.#channels.delete(channel);
      }
      if (this.#channels.size === 0) this.#stopHeartbeat();
    };
    res.on('close', unsubscribe);
    return unsubscribe;
  }

  // Sends `type` with `data` to everyone on `channel`. Returns how many received it.
  publish(channel, type, data = {}) {
    const set = this.#channels.get(channel);
    if (!set) return 0;
    const frame = `event: ${type}\ndata: ${JSON.stringify({ channel, ...data })}\n\n`;
    for (const res of set) res.write(frame);
    return set.size;
  }

  subscriberCount(channel) {
    return this.#channels.get(channel)?.size ?? 0;
  }

  // Ends every stream (server shutdown, tests).
  close() {
    for (const set of this.#channels.values()) for (const res of set) res.end();
    this.#channels.clear();
    this.#stopHeartbeat();
  }

  #startHeartbeat() {
    if (this.#heartbeat) return;
    this.#heartbeat = setInterval(() => {
      const seen = new Set();
      for (const set of this.#channels.values()) {
        for (const res of set) {
          if (seen.has(res)) continue;
          seen.add(res);
          res.write(': ping\n\n'); // a comment line keeps proxies from closing the stream
        }
      }
    }, this.#heartbeatMs);
    this.#heartbeat.unref?.();
  }

  #stopHeartbeat() {
    clearInterval(this.#heartbeat);
    this.#heartbeat = null;
  }
}

// Used where no hub is wired (unit tests with fakes).
const NO_LIVE = Object.freeze({ publish: () => 0 });

module.exports = { LiveUpdateHub, NO_LIVE, HEARTBEAT_MS };
