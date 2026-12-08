// Frame for pages anyone may open without logging in (browse events, event
// details): logo plus log-in and sign-up links instead of the role menu.
import { Link } from 'react-router';
import { Logo } from './ui';

export function PublicLayout({ children }) {
  return (
    <div className="app">
      <header className="topbar">
        <Link to="/events" className="brand-link">
          <Logo />
          <span className="wordmark">Eventide</span>
        </Link>
        <div className="topbar-user">
          <Link to="/login" className="btn-logout" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>
            Log in
          </Link>
          <Link to="/signup" className="btn btn-amber btn-small">
            Sign up
          </Link>
        </div>
      </header>
      <main className="content" style={{ maxWidth: 1180, width: '100%', margin: '0 auto' }}>
        {children}
      </main>
    </div>
  );
}
