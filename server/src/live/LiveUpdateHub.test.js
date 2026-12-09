const { EventEmitter } = require('events');
const { LiveUpdateHub } = require('./LiveUpdateHub');

class FakeResponse extends EventEmitter {
  constructor() {
    super();
    this.chunks = [];
    this.ended = false;
  }
  writeHead(status, headers) {
    this.status = status;
    this.headers = headers;
  }
  write(chunk) {
    this.chunks.push(chunk);
  }
  end() {
    this.ended = true;
  }
  get text() {
    return this.chunks.join('');
  }
}

afterEach(() => jest.useRealTimers());

describe('LiveUpdateHub', () => {
  test('a subscriber receives what is published on its channels only', () => {
    const hub = new LiveUpdateHub();
    const a = new FakeResponse();
    const b = new FakeResponse();
    hub.subscribe(a, ['event:1', 'chat:1']);
    hub.subscribe(b, ['event:2']);
    expect(a.headers['Content-Type']).toMatch('text/event-stream');
    expect(a.text).toContain('event: ready');
    expect(hub.publish('event:1', 'seats', { entriesLeft: 4 })).toBe(1);
    expect(a.text).toContain('event: seats\ndata: {"channel":"event:1","entriesLeft":4}\n\n');
    expect(b.text).not.toContain('seats');
    expect(hub.publish('user:9', 'notification')).toBe(0);
    hub.close();
  });

  test('closing the connection unsubscribes it', () => {
    const hub = new LiveUpdateHub();
    const res = new FakeResponse();
    hub.subscribe(res, ['chat:3']);
    expect(hub.subscriberCount('chat:3')).toBe(1);
    res.emit('close');
    expect(hub.subscriberCount('chat:3')).toBe(0);
    expect(hub.publish('chat:3', 'chat')).toBe(0);
  });

  test('sends a heartbeat comment every 25 seconds while anyone listens', () => {
    jest.useFakeTimers();
    const hub = new LiveUpdateHub();
    const res = new FakeResponse();
    hub.subscribe(res, ['event:1', 'event:2']);
    jest.advanceTimersByTime(25_000);
    expect(res.chunks.filter((c) => c === ': ping\n\n')).toHaveLength(1); // once per stream, not per channel
    res.emit('close');
    jest.advanceTimersByTime(50_000);
    expect(res.chunks.filter((c) => c === ': ping\n\n')).toHaveLength(1);
  });

  test('close() ends every stream', () => {
    const hub = new LiveUpdateHub();
    const res = new FakeResponse();
    hub.subscribe(res, ['event:1']);
    hub.close();
    expect(res.ended).toBe(true);
    expect(hub.subscriberCount('event:1')).toBe(0);
  });
});
