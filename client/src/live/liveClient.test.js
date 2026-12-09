import { afterEach, describe, expect, test, vi } from 'vitest';
import { connectLive, liveStatus, MAX_FAILURES, PAUSED_RETRY_MS, RETRY_MS } from './liveClient';

// A fake EventSource the test drives by hand.
class FakeSource {
  static all = [];
  constructor(url) {
    this.url = url;
    this.listeners = {};
    this.closed = false;
    FakeSource.all.push(this);
  }
  addEventListener(type, fn) {
    (this.listeners[type] ??= []).push(fn);
  }
  emit(type, data = {}) {
    (this.listeners[type] ?? []).forEach((fn) => fn({ data: JSON.stringify(data) }));
  }
  close() {
    this.closed = true;
  }
}

const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  FakeSource.all = [];
  vi.useRealTimers();
});

function connect(extra = {}) {
  const messages = [];
  const statuses = [];
  const timers = [];
  const close = connectLive({
    channels: ['event:5', 'chat:5'],
    getToken: async () => 'tok-1',
    onMessage: (type, data) => messages.push([type, data]),
    onStatus: (s) => statuses.push(s),
    EventSourceImpl: FakeSource,
    setTimer: (fn, ms) => timers.push({ fn, ms }),
    clearTimer: () => {},
    ...extra,
  });
  return { messages, statuses, timers, close };
}

describe('connectLive', () => {
  test('opens the stream with a token and the channels, then passes messages on', async () => {
    const { messages, statuses } = connect();
    await flush();
    const source = FakeSource.all[0];
    expect(source.url).toBe('/api/live?token=tok-1&channels=event%3A5%2Cchat%3A5');
    source.emit('ready');
    expect(statuses.at(-1)).toBe('live');
    source.emit('seats', { channel: 'event:5' });
    source.emit('chat', { channel: 'chat:5', messageId: 9 });
    expect(messages).toEqual([['seats', { channel: 'event:5' }], ['chat', { channel: 'chat:5', messageId: 9 }]]);
  });

  test('reconnects with a fresh token; after 3 failures it is paused and retries every 15 s', async () => {
    let n = 0;
    const { statuses, timers, close } = connect({ getToken: async () => `tok-${(n += 1)}` });
    for (let i = 1; i <= MAX_FAILURES; i += 1) {
      await flush();
      FakeSource.all.at(-1).onerror();
      expect(FakeSource.all.at(-1).closed).toBe(true);
      expect(timers.at(-1).ms).toBe(i < MAX_FAILURES ? RETRY_MS : PAUSED_RETRY_MS);
      if (i < MAX_FAILURES) timers.at(-1).fn();
    }
    expect(statuses.at(-1)).toBe('paused');
    expect(liveStatus.isPaused()).toBe(true);

    timers.at(-1).fn(); // the server is back
    await flush();
    expect(FakeSource.all.at(-1).url).toContain('token=tok-4');
    FakeSource.all.at(-1).emit('ready');
    expect(statuses.at(-1)).toBe('live');
    expect(liveStatus.isPaused()).toBe(false);
    close();
  });

  test('a failed token request counts as a failure', async () => {
    const { timers } = connect({ getToken: async () => Promise.reject(new Error('offline')) });
    await flush();
    expect(FakeSource.all).toHaveLength(0);
    expect(timers).toHaveLength(1);
  });

  test('without EventSource it reports "off" so pages poll instead', () => {
    const { statuses } = connect({ EventSourceImpl: undefined });
    expect(statuses).toEqual(['off']);
  });

  test('closing stops the stream and clears the paused state', async () => {
    const { timers, close } = connect();
    for (let i = 0; i < MAX_FAILURES; i += 1) {
      await flush();
      FakeSource.all.at(-1).onerror();
      if (i < MAX_FAILURES - 1) timers.at(-1).fn();
    }
    expect(liveStatus.isPaused()).toBe(true);
    close();
    expect(liveStatus.isPaused()).toBe(false);
  });
});
