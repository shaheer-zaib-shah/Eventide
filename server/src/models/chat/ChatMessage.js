// One message of an event chat (SRS 3.6). Text is plain: it is stored and
// returned exactly as typed (trimmed), and the browser shows it as text, so
// HTML or script never runs (FR-CHAT-10). A deleted message keeps its row but
// is shown to everyone as "Message removed" (FR-CHAT-07).
const { ValidationError } = require('../../errors');

const MAX_LENGTH = 1000;
const STAFF_BADGES = Object.freeze({ organizer: 'ORGANIZER', judge: 'JUDGE', admin: 'ADMIN' });

class ChatMessage {
  #id;
  #eventId;
  #sender; // { id, name, role, teamName }
  #body;
  #sentAt;
  #deletedAt;

  constructor({ id, eventId, sender, body, sentAt, deletedAt = null }) {
    this.#id = id;
    this.#eventId = eventId;
    this.#sender = sender;
    this.#body = body;
    this.#sentAt = sentAt;
    this.#deletedAt = deletedAt;
  }

  // The text to store, or a ValidationError naming the rule (FR-CHAT-03).
  static cleanBody(raw) {
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (text.length === 0) throw new ValidationError('Type a message before sending.', { field: 'body' });
    if (text.length > MAX_LENGTH) throw new ValidationError(`A message can be at most ${MAX_LENGTH} characters.`, { field: 'body' });
    return text;
  }

  // Role badge shown beside the name (FR-CHAT-05); participants have none.
  static badgeFor(role) {
    return STAFF_BADGES[role] ?? null;
  }

  get id() {
    return this.#id;
  }

  get eventId() {
    return this.#eventId;
  }

  get senderId() {
    return this.#sender.id;
  }

  get isDeleted() {
    return this.#deletedAt !== null;
  }

  // The sender may delete their own message; the event's organizer and admins any (FR-CHAT-06).
  canBeDeletedBy(user, { isEventOrganizer = false } = {}) {
    if (user.getRole() === 'admin' || isEventOrganizer) return true;
    return user.getId() === this.#sender.id;
  }

  // What a member sees. A deleted message carries no text and no sender.
  toJSON(viewerId = null) {
    if (this.isDeleted) {
      return { id: this.#id, deleted: true, body: null, sender: null, sentAt: this.#sentAt, mine: false };
    }
    return {
      id: this.#id,
      deleted: false,
      body: this.#body,
      sender: { id: this.#sender.id, name: this.#sender.name, badge: ChatMessage.badgeFor(this.#sender.role), teamName: this.#sender.teamName ?? null },
      sentAt: this.#sentAt,
      mine: viewerId === this.#sender.id,
    };
  }
}

ChatMessage.MAX_LENGTH = MAX_LENGTH;

module.exports = ChatMessage;
