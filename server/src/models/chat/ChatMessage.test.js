const ChatMessage = require('./ChatMessage');
const { ValidationError } = require('../../errors');

const user = (id, role) => ({ getId: () => id, getRole: () => role });
const message = (over = {}) =>
  new ChatMessage({ id: 7, eventId: 3, sender: { id: 10, name: 'Hamza Ali', role: 'participant', teamName: 'Team Nova' }, body: 'Hi', sentAt: '2031-03-12T08:43:00Z', ...over });

describe('ChatMessage.cleanBody (FR-CHAT-03)', () => {
  test('trims and keeps 1 to 1000 characters', () => {
    expect(ChatMessage.cleanBody('  hello  ')).toBe('hello');
    expect(ChatMessage.cleanBody('x'.repeat(1000))).toHaveLength(1000);
  });

  test.each([[''], ['    '], [undefined], [42]])('refuses an empty message (%p)', (raw) => {
    expect(() => ChatMessage.cleanBody(raw)).toThrow(new ValidationError('Type a message before sending.'));
  });

  test('refuses 1001 characters', () => {
    expect(() => ChatMessage.cleanBody('x'.repeat(1001))).toThrow('A message can be at most 1000 characters.');
  });

  test('keeps HTML as plain text (FR-CHAT-10)', () => {
    expect(ChatMessage.cleanBody('<script>alert(1)</script>')).toBe('<script>alert(1)</script>');
  });
});

describe('ChatMessage', () => {
  test('shows the sender with a role badge and team (FR-CHAT-05)', () => {
    expect(message().toJSON(10)).toEqual({
      id: 7, deleted: false, body: 'Hi', sentAt: '2031-03-12T08:43:00Z', mine: true,
      sender: { id: 10, name: 'Hamza Ali', badge: null, teamName: 'Team Nova' },
    });
    const judge = message({ sender: { id: 4, name: 'Dr. Imran', role: 'judge' } }).toJSON(10);
    expect(judge.sender).toEqual({ id: 4, name: 'Dr. Imran', badge: 'JUDGE', teamName: null });
    expect(judge.mine).toBe(false);
    expect(ChatMessage.badgeFor('organizer')).toBe('ORGANIZER');
    expect(ChatMessage.badgeFor('admin')).toBe('ADMIN');
  });

  test('a deleted message hides its text and sender (FR-CHAT-07)', () => {
    const json = message({ deletedAt: '2031-03-12T09:00:00Z' }).toJSON(10);
    expect(json).toEqual({ id: 7, deleted: true, body: null, sender: null, sentAt: '2031-03-12T08:43:00Z', mine: false });
  });

  test('sender, the event organizer and admins may delete; others may not (FR-CHAT-06)', () => {
    const m = message();
    expect(m.canBeDeletedBy(user(10, 'participant'))).toBe(true);
    expect(m.canBeDeletedBy(user(11, 'participant'))).toBe(false);
    expect(m.canBeDeletedBy(user(20, 'organizer'))).toBe(false);
    expect(m.canBeDeletedBy(user(20, 'organizer'), { isEventOrganizer: true })).toBe(true);
    expect(m.canBeDeletedBy(user(1, 'admin'))).toBe(true);
    expect(m.canBeDeletedBy(user(4, 'judge'))).toBe(false);
  });
});
