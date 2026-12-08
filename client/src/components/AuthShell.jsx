// Shared frame of the login and sign-up screens: navy brand panel + tabs.
import { Link } from 'react-router';
import { Logo } from './ui';

export function AuthShell({ active, brand, children }) {
  return (
    <div className="auth">
      <section className="auth-brand" aria-label="About Eventide">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Logo size={36} />
          <span className="wordmark" style={{ fontSize: 24 }}>
            Eventide
          </span>
        </div>
        {brand}
      </section>
      <main className="auth-main">
        <div className="auth-card">
          <nav aria-label="Account" className="auth-tabs">
            <Link to="/login" aria-current={active === 'login' ? 'page' : undefined}>
              Log in
            </Link>
            <Link to="/signup" aria-current={active === 'signup' ? 'page' : undefined}>
              Sign up
            </Link>
          </nav>
          {children}
        </div>
      </main>
    </div>
  );
}
