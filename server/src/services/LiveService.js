// Who may listen to which live channel (SDS 3.4, FR-LIVE-01..04). The browser's
// EventSource cannot send an Authorization header, so it first gets a
// short-lived stream token (60 s, usable only for /api/live) and puts it in
// the URL; a leaked URL is useless a minute later.
const { ValidationError, ForbiddenError } = require('../errors');

const CHANNEL = /^(event|leaderboard|chat|user|hostel):([1-9]\d{0,9})$/;
const MAX_CHANNELS = 20;

class LiveService {
  #tokens;
  #auth;
  #chat;
  #hub;

  constructor({ tokenService, authService, chatService, liveHub }) {
    this.#tokens = tokenService;
    this.#auth = authService;
    this.#chat = chatService;
    this.#hub = liveHub;
  }

  issueStreamToken(user) {
    return { token: this.#tokens.issue(user, { purpose: 'live', expiresIn: '60s' }), expiresInSeconds: 60 };
  }

  // Checks the token and every channel, then starts the stream on `res`.
  async open(token, channelList, res) {
    const user = await this.#auth.authenticateToken(token, { purpose: 'live' });
    const channels = await this.authorize(user, channelList);
    return this.#hub.subscribe(res, channels);
  }

  // event:*, leaderboard:* and hostel:* carry only "something changed" hints, so anyone
  // may listen; chat:* needs chat membership; user:* only its own user.
  async authorize(user, channelList) {
    const channels = [...new Set(String(channelList ?? '').split(',').map((c) => c.trim()).filter(Boolean))];
    if (channels.length === 0) throw new ValidationError('channels: name at least one channel', { field: 'channels' });
    if (channels.length > MAX_CHANNELS) throw new ValidationError(`channels: at most ${MAX_CHANNELS} at a time`, { field: 'channels' });
    for (const channel of channels) {
      const match = CHANNEL.exec(channel);
      if (!match) throw new ValidationError(`channels: "${channel}" is not a channel`, { field: 'channels' });
      const [, kind, id] = match;
      if (kind === 'user' && Number(id) !== user.getId()) throw new ForbiddenError('You can only follow your own notifications.');
      if (kind === 'chat') await this.#chat.assertMember(user, Number(id));
    }
    return channels;
  }
}

module.exports = LiveService;
