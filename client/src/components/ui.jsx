// Small shared UI pieces in the Eventide look (see styles/app.css).
import { useId } from 'react';

// Rounded "e" mark on the brand gradient.
export function Logo({ size = 32 }) {
  const gradId = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8B7CFF" />
          <stop offset="0.55" stopColor="#5B8CFF" />
          <stop offset="1" stopColor="#22D3EE" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="12" fill={`url(#${gradId})`} />
      <path
        d="M27.5 24.5A8.5 8.5 0 1 1 28.4 19H12.2"
        stroke="#fff"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="30" cy="10.5" r="2.4" fill="#A3E635" />
    </svg>
  );
}

// Initials on a colour picked from the name, so the same person always gets
// the same colour.
const AVATAR_COLOURS = [
  ['#8b7cff', '#5b8cff'],
  ['#22d3ee', '#3b82f6'],
  ['#f472b6', '#a855f7'],
  ['#a3e635', '#22c55e'],
  ['#fbbf24', '#f97316'],
  ['#2dd4bf', '#0ea5e9'],
];

export function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return ((parts[0][0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function Avatar({ name, size = 36, className = '' }) {
  let hash = 0;
  for (const ch of name ?? '') hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const [from, to] = AVATAR_COLOURS[hash % AVATAR_COLOURS.length];
  return (
    <span
      className={`avatar ${className}`.trim()}
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.38),
        background: `linear-gradient(135deg, ${from}, ${to})`,
      }}
    >
      {initials(name)}
    </span>
  );
}

// Label + input + hint + error, wired for screen readers.
export function TextField({ label, error, hint, optional = false, id, ...inputProps }) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  return (
    <div className="field">
      <label htmlFor={inputId} className="field-label">
        {label} {optional && <span className="optional">(optional)</span>}
      </label>
      <input
        id={inputId}
        className="input"
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={[errorId, hintId].filter(Boolean).join(' ') || undefined}
        {...inputProps}
      />
      {error && (
        <p id={errorId} className="field-error">
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      )}
    </div>
  );
}

export function SelectField({ label, id, children, ...selectProps }) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <div className="field">
      <label htmlFor={selectId} className="field-label">
        {label}
      </label>
      <select id={selectId} className="select" {...selectProps}>
        {children}
      </select>
    </div>
  );
}

export function ErrorAlert({ error }) {
  if (!error) return null;
  const message = typeof error === 'string' ? error : error.message;
  return (
    <div role="alert" className="alert alert-error">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <circle cx="9" cy="9" r="7.5" stroke="currentColor" strokeWidth="1.6" />
        <path d="M9 5v4.5M9 12.2v.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      <span>
        {message}
        {error.requestId && <> (reference {error.requestId})</>}
      </span>
    </div>
  );
}

export function SavedNote({ children }) {
  return (
    <p role="status" className="status-ok">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M4 9.5l3 3 7-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {children}
    </p>
  );
}

export function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
