// Small shared UI pieces in the Eventide look (see styles/app.css).
import { useId } from 'react';

export function Logo({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <circle cx="18" cy="20" r="9" stroke="#E0A23B" strokeWidth="2.8" />
      <path d="M3 22h30" stroke="#F3F1EA" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M8 28h20" stroke="#F3F1EA" strokeWidth="2.8" strokeLinecap="round" opacity="0.55" />
    </svg>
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

// "1–7 March 2027" from two ISO dates.
export function formatDateRange(startsOn, endsOn) {
  const opts = { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' };
  const start = new Date(`${startsOn}T00:00:00Z`);
  const end = new Date(`${endsOn}T00:00:00Z`);
  if (start.getUTCMonth() === end.getUTCMonth() && start.getUTCFullYear() === end.getUTCFullYear()) {
    return `${start.getUTCDate()}–${end.toLocaleDateString('en-GB', opts)}`;
  }
  return `${start.toLocaleDateString('en-GB', opts)} – ${end.toLocaleDateString('en-GB', opts)}`;
}

export function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
