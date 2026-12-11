// Frame for pages anyone may open without logging in (browse events, event
// details): logo, event search, and log-in / sign-up instead of the role menu.
import { Link } from 'react-router';
import { Logo } from './ui';
import { TopSearch } from './AppLayout';

export function PublicLayout({ children }) {
  return (
    <div className="public">
      <header className="topbar glass">
        <Link to="/events" className="brand-link" aria-label="Eventide home">
          <Logo size={36} />
          <span className="wordmark">Eventide</span>
        </Link>
        <TopSearch />
        <div className="topbar-user">
          <Link to="/login" className="btn btn-plain btn-small">
            Log in
          </Link>
          <Link to="/signup" className="btn btn-primary btn-small">
            Sign up
          </Link>
        </div>
      </header>
      <main className="content">{children}</main>
    </div>
  );
}
