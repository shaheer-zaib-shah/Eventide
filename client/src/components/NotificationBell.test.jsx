// The notification bell (FR-LIVE-03) and the "live updates paused" hint (FR-LIVE-04).
import { afterEach, describe, expect, test, vi } from 'vitest';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { USERS, loggedInAs, renderAt } from '../test/appHarness';
import { connectLive, MAX_FAILURES } from '../live/liveClient';

afterEach(() => vi.unstubAllGlobals());

const NOW = new Date().toISOString();
const note = (id, title, read = false, extra = {}) => ({ id, kind: 'payment_verified', title, body: '', link: '/participant/registrations', createdAt: NOW, read, ...extra });

function withNotifications(list) {
  const state = { list };
  const unread = () => state.list.filter((n) => !n.read).length;
  return {
    'GET /notifications': () => [200, { notifications: state.list, unread: unread() }],
    'POST /notifications/read-all': () => {
      state.list = state.list.map((n) => ({ ...n, read: true }));
      return [200, { notifications: state.list, unread: 0 }];
    },
    'POST /notifications/1/read': () => {
      state.list = state.list.map((n) => (n.id === 1 ? { ...n, read: true } : n));
      return [200, { notifications: state.list, unread: unread() }];
    },
    'GET /registrations/mine': () => [200, { registrations: [] }],
  };
}

describe('notification bell', () => {
  test('shows the unread count and the latest notifications', async () => {
    loggedInAs(USERS.participant, withNotifications([note(1, 'Payment verified', false, { body: 'Hackathon Sprint is confirmed.' }), note(2, 'Schedule changed', true)]));
    renderAt('/profile');
    const bell = await screen.findByRole('button', { name: 'Notifications, 1 unread' });
    await userEvent.click(bell);
    const panel = screen.getByRole('region', { name: 'Notifications' });
    expect(within(panel).getByText('Payment verified')).toBeInTheDocument();
    expect(within(panel).getByText('Hackathon Sprint is confirmed.')).toBeInTheDocument();
    expect(within(panel).getByText('(unread)')).toBeInTheDocument();
    expect(within(panel).getAllByText('Just now')).toHaveLength(2);
  });

  test('mark all as read clears the count', async () => {
    const calls = loggedInAs(USERS.participant, withNotifications([note(1, 'Payment verified'), note(3, 'Results published')]));
    renderAt('/profile');
    await userEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    await userEvent.click(screen.getByRole('button', { name: 'Mark all as read' }));
    expect(await screen.findByRole('button', { name: 'Notifications' })).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path === '/notifications/read-all')).toBe(true);
  });

  test('opening a notification marks it read and follows its link', async () => {
    const calls = loggedInAs(USERS.participant, withNotifications([note(1, 'Payment verified')]));
    renderAt('/profile');
    await userEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    await userEvent.click(screen.getByRole('link', { name: /Payment verified/ }));
    expect(calls.some((c) => c.method === 'POST' && c.path === '/notifications/1/read')).toBe(true);
    expect(screen.queryByRole('region', { name: 'Notifications' })).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'My registrations' })).toBeInTheDocument();
  });

  test('an empty bell says what will appear', async () => {
    loggedInAs(USERS.organizer, withNotifications([]));
    renderAt('/profile');
    await userEvent.click(await screen.findByRole('button', { name: 'Notifications' }));
    expect(screen.getByText(/Nothing yet/)).toBeInTheDocument();
  });
});

describe('live updates paused hint', () => {
  test('appears after 3 failed attempts and goes away on reconnect', async () => {
    loggedInAs(USERS.participant, withNotifications([]));
    renderAt('/profile');
    await screen.findByRole('button', { name: 'Notifications' });
    expect(screen.queryByText('Live updates paused.')).not.toBeInTheDocument();

    // A connection the test controls, sharing the page's paused state.
    const sources = [];
    class Source {
      constructor() {
        sources.push(this);
      }
      addEventListener(type, fn) {
        if (type === 'ready') this.ready = fn;
      }
      close() {}
    }
    const timers = [];
    let close;
    await act(async () => {
      close = connectLive({ channels: ['event:1'], getToken: async () => 't', onMessage: () => {}, EventSourceImpl: Source, setTimer: (fn) => timers.push(fn), clearTimer: () => {} });
    });
    for (let i = 0; i < MAX_FAILURES; i += 1) {
      await act(async () => {
        sources.at(-1).onerror();
        if (i < MAX_FAILURES - 1) await timers.at(-1)();
      });
    }
    expect(await screen.findByText('Live updates paused.')).toBeInTheDocument();
    await act(async () => {
      await timers.at(-1)();
      sources.at(-1).ready();
    });
    expect(screen.queryByText('Live updates paused.')).not.toBeInTheDocument();
    act(() => close());
  });
});
