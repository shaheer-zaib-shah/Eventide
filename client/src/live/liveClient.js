// Live updates over server-sent events (FR-LIVE-01..04). A connection asks the
// server for a 60-second stream token, opens /api/live for its channels and
// calls onMessage(type, data) for each event. If the stream drops it
// reconnects with a fresh token; after 3 failed attempts in a row it reports
// "paused" (pages then poll every 15 s) and keeps retrying every 15 s.
export const MAX_FAILURES = 3;
export const RETRY_MS = 2000;
export const PAUSED_RETRY_MS = 15000;
export const FALLBACK_POLL_MS = 15000;

// Every event type the server sends (see the publishers in the server services).
export const EVENT_TYPES = ['seats', 'status', 'schedule', 'leaderboard', 'chat', 'notification'];

// ---- shared status, for the "live updates paused" hint ---------------------------------
const paused = new Set();
const listeners = new Set();

function setPaused(id, isPaused) {
  const before = paused.size > 0;
  if (isPaused) paused.add(id);
  else paused.delete(id);
  if (before !== paused.size > 0) listeners.forEach((l) => l());
}

export const liveStatus = {
  isPaused: () => paused.size > 0,
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

let nextId = 1;

/**
 * @param {{ channels: string[], getToken: () => Promise<string>, onMessage: (type: string, data: object) => void,
 *           onStatus?: (status: 'connecting'|'live'|'paused'|'off') => void, EventSourceImpl?: typeof EventSource,
 *           setTimer?: typeof setTimeout, clearTimer?: typeof clearTimeout }} options
 * @returns {() => void} closes the connection
 */
export function connectLive({ channels, getToken, onMessage, onStatus = () => {}, EventSourceImpl = globalThis.EventSource, setTimer = setTimeout, clearTimer = clearTimeout }) {
  if (typeof EventSourceImpl !== 'function' || channels.length === 0) {
    onStatus('off'); // no live updates possible: pages fall back to polling
    return () => {};
  }
  const id = nextId++;
  let source = null;
  let timer = null;
  let failures = 0;
  let closed = false;

  const report = (status) => {
    setPaused(id, status === 'paused');
    onStatus(status);
  };

  function failed() {
    if (closed) return;
    source?.close();
    source = null;
    failures += 1;
    if (failures >= MAX_FAILURES) report('paused');
    timer = setTimer(open, failures >= MAX_FAILURES ? PAUSED_RETRY_MS : RETRY_MS);
  }

  async function open() {
    if (closed) return;
    if (failures < MAX_FAILURES) report('connecting');
    let token;
    try {
      token = await getToken();
    } catch {
      failed();
      return;
    }
    if (closed) return;
    const url = `/api/live?token=${encodeURIComponent(token)}&channels=${encodeURIComponent(channels.join(','))}`;
    source = new EventSourceImpl(url);
    source.addEventListener('ready', () => {
      failures = 0;
      report('live');
    });
    for (const type of EVENT_TYPES) {
      source.addEventListener(type, (e) => {
        let data = {};
        try {
          data = JSON.parse(e.data);
        } catch {
          /* a malformed frame is ignored */
        }
        onMessage(type, data);
      });
    }
    // The stream token is short-lived, so the browser's own retry would fail:
    // close and reconnect with a fresh token instead.
    source.onerror = failed;
  }

  open();
  return () => {
    closed = true;
    clearTimer(timer);
    source?.close();
    setPaused(id, false);
  };
}
