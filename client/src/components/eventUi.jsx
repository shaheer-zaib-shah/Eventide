// Small pieces shared by the Module 2 pages.
import { Link } from 'react-router';
import { CATEGORY_LABEL, STATUS_LABEL, placesText, takenPercent } from '../lib/eventFormat';

export function CategoryTag({ category }) {
  return <span className={`tag tag-${category}`}>{CATEGORY_LABEL[category] ?? category}</span>;
}

export function StatusBadge({ status }) {
  return <span className={`badge badge-${status}`}>{STATUS_LABEL[status] ?? status}</span>;
}

// "14 of 20 teams left" with a bar. LIVE marks values that will update by
// themselves once live updates arrive (Module 5).
export function PlacesMeter({ event }) {
  return (
    <div className="meter">
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>{placesText(event)}</span>
        <span className="live" aria-hidden="true">
          LIVE
        </span>
      </div>
      <div className="meter-bar">
        <span style={{ width: `${takenPercent(event)}%` }} />
      </div>
    </div>
  );
}

export function BackLink({ to, children }) {
  return (
    <Link to={to} className="back-link">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {children}
    </Link>
  );
}

export function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
