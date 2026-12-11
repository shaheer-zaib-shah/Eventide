// Shared frame of the login and sign-up screens: brand side with floating
// event cards on the glow background, and the form in a glass card.
import { Link } from 'react-router';
import { Logo } from './ui';

export function AuthShell({ active, brand, children }) {
  return (
    <div className="auth">
      <section className="auth-brand" aria-label="About Eventide">
        <Link to="/events" className="brand-link" aria-label="Eventide home">
          <Logo size={40} />
          <span className="wordmark" style={{ fontSize: 24 }}>
            Eventide
          </span>
        </Link>
        {brand}
      </section>
      <main className="auth-main">
        <div className="auth-card glass">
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
