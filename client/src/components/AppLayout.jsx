// Frame of every page after login: top bar + role menu (SDS 6.2). The menu
// comes from the server (user.getDashboard()), so each role sees its own.
import { NavLink, Outlet, useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { HOME_BY_ROLE } from '../api/usersApi';
import { Logo } from './ui';
import { NotificationBell } from './NotificationBell';
import { LivePausedHint } from './LivePausedHint';

export function AppLayout({ children }) {
  const { user, dashboard, logout } = useAuth();
  const navigate = useNavigate();
  const home = HOME_BY_ROLE[user.role];

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="app">
      <header className="topbar">
        <NavLink to={home} className="brand-link">
          <Logo />
          <span className="wordmark">Eventide</span>
        </NavLink>
        <div className="topbar-user">
          <NotificationBell userId={user.id} />
          <NavLink to="/profile" className="user-link" aria-label={`My profile: ${user.fullName}, ${user.role}`}>
            <span className="user-name">{user.fullName}</span>
            <span className="user-role">{user.role}</span>
          </NavLink>
          <button type="button" className="btn-logout" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </header>
      <div className="app-body">
        <nav aria-label="Main" className="sidenav">
          <ul>
            {(dashboard?.menu ?? []).map((item) => (
              <li key={item.path}>
                <NavLink to={item.path} end className={({ isActive }) => (isActive ? 'active' : undefined)}>
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <main className="content">
          <LivePausedHint />
          {children ?? <Outlet />}
        </main>
      </div>
    </div>
  );
}
