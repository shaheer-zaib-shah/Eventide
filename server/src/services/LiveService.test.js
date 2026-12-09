const LiveService = require('./LiveService');
const { ForbiddenError } = require('../errors');

const ALI = { getId: () => 10, getRole: () => 'participant' };

function setup() {
  const chatService = { assertMember: jest.fn(async (user, eventId) => { if (eventId !== 5) throw new ForbiddenError('You can chat only in events you are confirmed in.'); }) };
  const tokenService = { issue: jest.fn(() => 'stream-token') };
  const authService = { authenticateToken: jest.fn(async () => ALI) };
  const liveHub = { subscribe: jest.fn(() => () => {}) };
  return { service: new LiveService({ tokenService, authService, chatService, liveHub }), tokenService, authService, liveHub };
}

describe('LiveService', () => {
  test('issues a 60-second stream token', () => {
    const { service, tokenService } = setup();
    expect(service.issueStreamToken(ALI)).toEqual({ token: 'stream-token', expiresInSeconds: 60 });
    expect(tokenService.issue).toHaveBeenCalledWith(ALI, { purpose: 'live', expiresIn: '60s' });
  });

  test('event, leaderboard, own user and member chat channels are allowed', async () => {
    const { service } = setup();
    await expect(service.authorize(ALI, 'event:3, leaderboard:41,user:10,chat:5,event:3')).resolves.toEqual(['event:3', 'leaderboard:41', 'user:10', 'chat:5']);
  });

  test("another user's channel or a chat you are not in is 403", async () => {
    const { service } = setup();
    await expect(service.authorize(ALI, 'user:11')).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.authorize(ALI, 'chat:6')).rejects.toMatchObject({ statusCode: 403 });
  });

  test('missing, unknown or too many channels are 400', async () => {
    const { service } = setup();
    for (const bad of ['', undefined, 'payments:1', 'event:abc', 'event:0', Array.from({ length: 21 }, (_, i) => `event:${i + 1}`).join(',')]) {
      await expect(service.authorize(ALI, bad)).rejects.toMatchObject({ statusCode: 400 });
    }
  });

  test('open() checks the stream token, then subscribes', async () => {
    const { service, authService, liveHub } = setup();
    const res = {};
    await service.open('t', 'event:3', res);
    expect(authService.authenticateToken).toHaveBeenCalledWith('t', { purpose: 'live' });
    expect(liveHub.subscribe).toHaveBeenCalledWith(res, ['event:3']);
  });
});
