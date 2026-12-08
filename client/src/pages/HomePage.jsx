// Landing page of every role. The real dashboards come in Module 10; until
// then it greets the user and links to the first pages of their menu.
import { Link } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { useConvention } from '../hooks/useConvention';
import { formatDateRange } from '../components/ui';

const DESCRIPTIONS = {
  'Browse events': 'See every competition, its fee and seats left, and register.',
  'My registrations': 'Your seats, held places and payment status.',
  Payments: 'Upload payment proof and see what is confirmed.',
  Users: 'Find accounts, create organizers and judges.',
  Venues: 'Rooms, halls and labs with their capacity.',
  Packages: 'Sponsorship packages and what each includes.',
  Settings: 'Convention dates and how long seats are held.',
  'My events': 'Create events, set fees, rounds and schedules.',
  'Venue schedule': 'See which venues are free and when.',
  Registrations: 'Who signed up for your events.',
  'Score teams': 'Enter scores for the rounds you judge.',
  'Event chat': 'Talk with the teams and judges of an event.',
  Leaderboards: 'Scores as judges submit them.',
  Deliverables: 'What your package promises, and its progress.',
};

export function HomePage() {
  const { user, dashboard } = useAuth();
  const { convention } = useConvention();
  const firstName = user.role === 'admin' ? 'Admin' : user.fullName.replace(/^Dr\.?\s+/i, '').split(' ')[0];
  const shortcuts = (dashboard?.menu ?? []).slice(1).filter((item) => DESCRIPTIONS[item.label]).slice(0, 3);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Welcome, {firstName}</h1>
          {convention && (
            <p className="page-sub">
              {convention.name} runs {formatDateRange(convention.startsOn, convention.endsOn)}.
            </p>
          )}
        </div>
      </div>

      <div className="shortcuts">
        {shortcuts.map((item) => (
          <Link key={item.path} to={item.path} className="shortcut">
            <span className="shortcut-title">
              {item.label}
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <path d="M4 9h10M10 5l4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="shortcut-text">{DESCRIPTIONS[item.label]}</span>
          </Link>
        ))}
      </div>

      <div className="alert alert-info">
        <span>Your dashboard fills in as the convention gets going: registrations, payments and results will show up here.</span>
      </div>
    </>
  );
}
