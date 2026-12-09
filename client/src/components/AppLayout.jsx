// Frame of every page after login (SDS 6.2): a slim icon rail on the left and
// a glass top bar with event search, the notification bell and the user. The
// menu comes from the server (user.getDashboard()), so each role sees its own.
import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { HOME_BY_ROLE } from '../api/usersApi';
import { Avatar, Logo } from './ui';
import { Icon, iconForPath } from './icons';
import { NotificationBell } from './NotificationBell';
import { LivePausedHint } from './LivePausedHint';

const ROLE_LABEL = {
  admin: 'Admin',
  organizer: 'Organizer',
  participant: 'Participant',
  judge: 'Judge',
  sponsor: 'Sponsor',
};

// Short label under each rail icon; the full label stays as the link's name.
const SHORT_LABELS = {
  'Browse events': 'Events',
  'My events': 'Events',
  'My registrations': 'Tickets',
  'Venue schedule': 'Schedule',
  'Verify payments': 'Verify',
  'Event chat': 'Chat',
  'All chats': 'Chats',
  Accommodation: 'Stay',
  Leaderboards: 'Ranks',
  Registrations: 'Entries',
  'Score teams': 'Scoring',
  Deliverables: 'Deliver',
};

function shortLabel(label) {
  return SHORT_LABELS[label] ?? label;
}

export function TopSearch() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');

  function submit(e) {
    e.preventDefault();
    const term = q.trim();
    navigate(term ? `/events?q=${encodeURIComponent(term)}` : '/events');
  }

  return (
    <form role="search" className="top-search" onSubmit={submit}>
      <Icon name="search" size={18} />
      <label htmlFor="top-search-q" className="visually-hidden">
        Search events
      </label>
      <input
        id="top-search-q"
        type="search"
        placeholder="Search hackathons, contests, workshops…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
    </form>
  );
}

export function AppLayout({ children }) {
  const { user, dashboard, logout } = useAuth();
  const navigate = useNavigate();
  const home = HOME_BY_ROLE[user.role];
  const [menuOpen, setMenuOpen] = useState(false);

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className={`shell${menuOpen ? ' menu-open' : ''}`}>
      <aside className="rail glass">
        <NavLink to={home} className="rail-logo" aria-label="Eventide home">
          <Logo size={40} />
        </NavLink>
        <nav aria-label="Main" className="rail-nav">
          <ul>
            {(dashboard?.menu ?? []).map((item) => (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  end
                  aria-label={item.label}
                  title={item.label}
                  className={({ isActive }) => (isActive ? 'active' : undefined)}
                  onClick={() => setMenuOpen(false)}
                >
                  <span className="rail-icon">
                    <Icon name={iconForPath(item.path)} size={21} />
                  </span>
                  <span className="rail-text" aria-hidden="true">
                    {shortLabel(item.label)}
                  </span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <button type="button" className="rail-logout" onClick={handleLogout} aria-label="Log out" title="Log out">
          <Icon name="logout" size={20} />
        </button>
      </aside>

      <div className="shell-main">
        <header className="topbar glass">
          <button
            type="button"
            className="icon-btn menu-toggle"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <Icon name="menu" />
          </button>
          <TopSearch />
          <div className="topbar-user">
            <NotificationBell userId={user.id} />
            <NavLink to="/profile" className="user-link" aria-label={`My profile: ${user.fullName}, ${user.role}`}>
              <Avatar name={user.fullName} size={38} />
              <span className="user-text">
                <span className="user-name">{user.fullName}</span>
                <span className="user-role">{ROLE_LABEL[user.role] ?? user.role}</span>
              </span>
            </NavLink>
          </div>
        </header>
        <main className="content">
          <LivePausedHint />
          {children ?? <Outlet />}
        </main>
      </div>
      {menuOpen && <div className="rail-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />}
    </div>
  );
}
