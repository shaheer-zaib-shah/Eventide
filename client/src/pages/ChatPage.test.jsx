// Event chat (S6, UC-11, UC-12) against a fake API.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { USERS, loggedInAs, renderAt } from '../test/appHarness';

afterEach(() => vi.unstubAllGlobals());

const SENT = new Date().toISOString();
const event = (over = {}) => ({ id: 5, title: 'Hackathon Sprint', status: 'ongoing', ...over });
const msg = (id, name, body, over = {}) => ({ id, deleted: false, body, sentAt: SENT, mine: false, sender: { id: 100 + id, name, badge: null, teamName: null }, ...over });
const removed = (id) => ({ id, deleted: true, body: null, sender: null, sentAt: SENT, mine: false });

const chats = () => [
  200,
  {
    chats: [
      { eventId: 5, title: 'Hackathon Sprint', status: 'ongoing', unread: 0 },
      { eventId: 6, title: 'Valorant Cup', status: 'completed', unread: 2 },
    ],
  },
];
const members = () => [200, { members: { organizers: [{ id: 7, name: 'Sana Malik', teamName: null }], judges: [{ id: 12, name: 'Dr. Imran Qureshi', teamName: null }], participants: [{ id: 4, name: 'Ali Raza', teamName: 'Byte Me' }] } }];
const thread = (messages, over = {}, hasMore = false) => () => [200, { chat: { event: event(), readOnly: false, canModerate: false, ...over }, messages, hasMore }];

const MESSAGES = [
  msg(1, 'Sana Malik', 'Round 1 starts 09:00 in Lab 3.', { sender: { id: 7, name: 'Sana Malik', badge: 'ORGANIZER', teamName: null } }),
  msg(2, 'Hamza Ali', 'Is Wi-Fi available inside?', { sender: { id: 9, name: 'Hamza Ali', badge: null, teamName: 'Team Nova' } }),
  msg(3, 'Dr. Imran Qureshi', 'Yes.', { sender: { id: 12, name: 'Dr. Imran Qureshi', badge: 'JUDGE', teamName: null } }),
  removed(4),
  msg(5, 'Zainab', '<script>alert(1)</script>'),
];

describe('event chat', () => {
  test('opens the first chat: badges, teams, removed messages, plain-text HTML, unread counts and members', async () => {
    loggedInAs(USERS.participant, { 'GET /chats': chats, 'GET /events/5/chat': thread(MESSAGES), 'GET /events/5/chat/members': members });
    renderAt('/chat');
    const log = await screen.findByRole('log', { name: 'Messages' });
    expect(within(log).getByText('ORGANIZER')).toBeInTheDocument();
    expect(within(log).getByText('JUDGE')).toBeInTheDocument();
    expect(within(log).getByText('· Team Nova')).toBeInTheDocument();
    expect(within(log).getByText('Message removed')).toBeInTheDocument();
    expect(within(log).getByText('<script>alert(1)</script>')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Hackathon Sprint/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByLabelText('2 unread')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Members (3)' })).toBeInTheDocument();
    expect(within(log).queryByRole('button', { name: /Delete/ })).not.toBeInTheDocument();
  });

  test('sends a trimmed message and shows it; an empty message is not sent', async () => {
    const posted = [];
    const calls = loggedInAs(USERS.participant, {
      'GET /chats': chats,
      'GET /events/5/chat': () => thread(posted)(),
      'GET /events/5/chat/members': members,
      'POST /events/5/chat': (body) => {
        posted.push(msg(9, 'Ali Raza', body.body, { mine: true }));
        return [201, { message: posted.at(-1) }];
      },
    });
    renderAt('/chat/5');
    await screen.findByText('No messages yet. Say hello.');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Type a message before sending.');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await userEvent.type(screen.getByLabelText('Message'), '  Thanks! See you there.  ');
    expect(screen.getByText('26 / 1000')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(calls.find((c) => c.method === 'POST').body).toEqual({ body: 'Thanks! See you there.' });
    expect(await screen.findByText('Thanks! See you there.')).toBeInTheDocument();
    expect(screen.getByText('You')).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toHaveValue('');
  });

  test('sending too fast disables Send for a few seconds', async () => {
    loggedInAs(USERS.participant, {
      'GET /chats': chats,
      'GET /events/5/chat': thread([]),
      'GET /events/5/chat/members': members,
      'POST /events/5/chat': () => [429, { error: { code: 'TOO_MANY_REQUESTS', message: 'You are sending messages too fast', details: { retryAfterSeconds: 4 } } }],
    });
    renderAt('/chat/5');
    await userEvent.type(await screen.findByLabelText('Message'), 'again');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('You are sending messages too fast. Wait a few seconds and try again.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  test('a completed event is read-only', async () => {
    loggedInAs(USERS.participant, {
      'GET /chats': chats,
      'GET /events/6/chat': () => [200, { chat: { event: event({ id: 6, title: 'Valorant Cup', status: 'completed' }), readOnly: true, canModerate: false }, messages: [msg(1, 'Sara', 'gg')], hasMore: false }],
      'GET /events/6/chat/members': members,
    });
    renderAt('/chat/6');
    expect(await screen.findByText('This chat is read-only.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Message')).not.toBeInTheDocument();
    expect(screen.getByText('gg')).toBeInTheDocument();
  });

  test('a participant whose payment is pending is told why', async () => {
    loggedInAs(USERS.participant, {
      'GET /chats': chats,
      'GET /events/8/chat': () => [403, { error: { code: 'FORBIDDEN', message: 'You can chat only in events you are confirmed in.' } }],
      'GET /events/8/chat/members': () => [403, { error: { code: 'FORBIDDEN', message: 'You can chat only in events you are confirmed in.' } }],
    });
    renderAt('/chat/8');
    expect(await screen.findByText('You can chat only in events you are confirmed in.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See my registrations' })).toHaveAttribute('href', '/participant/registrations');
  });

  test('the organizer removes a message after confirming', async () => {
    const calls = loggedInAs(USERS.organizer, {
      'GET /chats': chats,
      'GET /events/5/chat': thread([msg(2, 'Usman Tariq', 'Selling my spot!!')], { canModerate: true }),
      'GET /events/5/chat/members': members,
      'DELETE /chat/2': () => [200, { message: removed(2) }],
    });
    renderAt('/chat/5');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete message from Usman Tariq' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Remove message' });
    expect(dialog).toHaveTextContent('Remove this message for everyone?');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText('Message removed')).toBeInTheDocument();
    expect(screen.queryByText('Selling my spot!!')).not.toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE' && c.path === '/chat/2')).toBe(true);
  });

  test('older messages load 50 at a time', async () => {
    const calls = loggedInAs(USERS.participant, {
      'GET /chats': chats,
      'GET /events/5/chat': (body, path) => (path.includes('before=71') ? [200, { chat: { event: event(), readOnly: false, canModerate: false }, messages: [msg(70, 'Sara', 'an older one')], hasMore: false }] : thread([msg(71, 'Sara', 'newest page')], {}, true)()),
      'GET /events/5/chat/members': members,
    });
    renderAt('/chat/5');
    await userEvent.click(await screen.findByRole('button', { name: 'Load older messages' }));
    expect(await screen.findByText('an older one')).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/events/5/chat?before=71')).toBe(true);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Load older messages' })).not.toBeInTheDocument());
    const bodies = within(screen.getByRole('log')).getAllByText(/older one|newest page/).map((n) => n.textContent);
    expect(bodies).toEqual(['an older one', 'newest page']);
  });
});
