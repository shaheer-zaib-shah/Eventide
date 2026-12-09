// Event Chat (SRS 3.6, UC-11, UC-12). One chat per event. Members are the
// event's confirmed participants, its organizer, judges assigned to any of its
// rounds, and admins — each User subclass answers that through canJoinChat()
// (BR-15). Sending is limited to 5 messages per 10 s per person and event, and
// a completed or cancelled event's chat is read-only.
const ChatMessage = require('../models/chat/ChatMessage');
const Event = require('../models/events/Event');
const { SlidingWindowLimiter } = require('../middleware/rateLimit');
const { NotFoundError, ForbiddenError, RuleViolationError, RateLimitError } = require('../errors');
const { NO_LIVE } = require('../live/LiveUpdateHub');

const PAGE_SIZE = 50;
const CLOSED = new Set([Event.STATUS.COMPLETED, Event.STATUS.CANCELLED]);
const NOT_MEMBER = 'You can chat only in events you are confirmed in.';

class ChatService {
  #chat;
  #events;
  #limiter;
  #now;
  #live;

  constructor({ chatRepository, eventRepository, chatLimiter = new SlidingWindowLimiter({ limit: 5, windowMs: 10_000 }), now = () => Date.now(), liveHub = NO_LIVE }) {
    this.#live = liveHub;
    this.#chat = chatRepository;
    this.#events = eventRepository;
    this.#limiter = chatLimiter;
    this.#now = now;
  }

  // The user's event chats with unread counts (FR-CHAT-10).
  async chats(user) {
    return this.#chat.chatsFor(user.getId(), user.getRole());
  }

  // Latest 50 messages, or 50 before `beforeId` (FR-CHAT-04). Opening the
  // latest page marks the chat as read.
  async open(user, eventId, { beforeId = null } = {}) {
    const event = await this.#memberEvent(user, eventId);
    const { messages, hasMore } = await this.#chat.page(event.id, { beforeId, limit: PAGE_SIZE });
    if (beforeId === null && messages.length > 0) {
      await this.#chat.markRead(event.id, user.getId(), messages[messages.length - 1].id);
    }
    return {
      event,
      readOnly: CLOSED.has(event.status),
      canModerate: this.#canModerate(user, event),
      messages: messages.map((m) => m.toJSON(user.getId())),
      hasMore,
    };
  }

  async members(user, eventId) {
    const event = await this.#memberEvent(user, eventId);
    return this.#chat.members(event.id);
  }

  // UC-11: send a message.
  async send(user, eventId, rawBody) {
    const event = await this.#memberEvent(user, eventId);
    if (CLOSED.has(event.status)) throw new RuleViolationError('This chat is read-only');
    const body = ChatMessage.cleanBody(rawBody);
    const waitMs = this.#limiter.hit(`${user.getId()}:${event.id}`, this.#now());
    if (waitMs > 0) {
      throw new RateLimitError('You are sending messages too fast', { retryAfterSeconds: Math.ceil(waitMs / 1000) });
    }
    const message = await this.#chat.add(event.id, user.getId(), body);
    await this.#chat.markRead(event.id, user.getId(), message.id);
    this.#live.publish(`chat:${event.id}`, 'chat', { eventId: event.id, messageId: message.id });
    return message.toJSON(user.getId());
  }

  // UC-12: the sender deletes their own message; the organizer or an admin any.
  async remove(user, messageId) {
    const message = await this.#chat.findMessage(messageId);
    if (!message) throw new NotFoundError('Message not found.');
    const event = await this.#memberEvent(user, message.eventId);
    const isEventOrganizer = event.organizerId === user.getId();
    if (!message.canBeDeletedBy(user, { isEventOrganizer })) {
      throw new ForbiddenError('You can delete only your own messages.');
    }
    if (!this.#canModerate(user, event) && CLOSED.has(event.status)) throw new RuleViolationError('This chat is read-only');
    if (message.isDeleted) return message.toJSON(user.getId());
    const removed = await this.#chat.softDelete(message.id, user.getId());
    this.#live.publish(`chat:${event.id}`, 'chat', { eventId: event.id, messageId: message.id, removed: true });
    return removed.toJSON(user.getId());
  }

  // For the live stream: may this user follow chat:{eventId}?
  async assertMember(user, eventId) {
    await this.#memberEvent(user, eventId);
  }

  #canModerate(user, event) {
    return user.getRole() === 'admin' || event.organizerId === user.getId();
  }

  async #memberEvent(user, eventId) {
    const event = await this.#events.findById(eventId);
    if (!event) throw new NotFoundError('Event not found.');
    const ctx = await this.#chat.memberContext(event.id, user.getId());
    if (!user.canJoinChat(event, ctx)) throw new ForbiddenError(NOT_MEMBER);
    if (event.status === Event.STATUS.DRAFT) throw new RuleViolationError('The chat opens when the event is published.');
    return event;
  }
}

ChatService.PAGE_SIZE = PAGE_SIZE;

module.exports = ChatService;
