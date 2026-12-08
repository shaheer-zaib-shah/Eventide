// Admin: users (FR-UM-03, FR-UM-07) — search, filter, page, create staff
// accounts, deactivate / reactivate.
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { usersApi } from '../api/usersApi';
import { ErrorAlert, SavedNote, SelectField, TextField, formatDate } from '../components/ui';

const PAGE_SIZE = 20;
const ROLE_NAMES = { admin: 'Admin', organizer: 'Organizer', participant: 'Participant', judge: 'Judge', sponsor: 'Sponsor' };
const EMPTY_STAFF = { role: 'organizer', fullName: '', email: '', phone: '', password: '' };

function CreateStaffForm({ onCreated, onCancel }) {
  const [form, setForm] = useState(EMPTY_STAFF);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const fieldErrors = error?.fieldErrors ?? {};
  const update = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { user } = await usersApi.createStaff({ ...form, phone: form.phone || undefined });
      onCreated(user);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <section className="card card-wide" aria-labelledby="create-h">
      <h2 id="create-h">New staff account</h2>
      {Object.keys(fieldErrors).length === 0 && <ErrorAlert error={error} />}
      <form className="grid-2" style={{ gap: 16 }} onSubmit={handleSubmit} noValidate>
        <SelectField label="Role" value={form.role} onChange={update('role')}>
          <option value="organizer">Organizer</option>
          <option value="judge">Judge</option>
        </SelectField>
        <TextField label="Full name" value={form.fullName} onChange={update('fullName')} error={fieldErrors.fullName} />
        <TextField label="Email" type="email" value={form.email} onChange={update('email')} error={fieldErrors.email} />
        <TextField label="Phone" optional type="tel" value={form.phone} onChange={update('phone')} error={fieldErrors.phone} />
        <div style={{ gridColumn: '1 / -1' }}>
          <TextField
            label="First password"
            type="text"
            autoComplete="off"
            value={form.password}
            onChange={update('password')}
            error={fieldErrors.password}
            hint="At least 8 characters, with a letter and a digit. Give it to them privately; they can change it in My profile."
          />
        </div>
        <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 12 }}>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Creating…' : 'Create account'}
          </button>
          <button type="button" className="btn btn-plain" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}

export function AdminUsersPage() {
  const { user: me } = useAuth();
  const [filters, setFilters] = useState({ q: '', role: '', status: '' });
  const [query, setQuery] = useState({ q: '', role: '', status: '', page: 1 });
  const [result, setResult] = useState({ users: [], total: 0, key: null, error: null });
  const [showCreate, setShowCreate] = useState(false);
  const [notice, setNotice] = useState(null);
  const [rowError, setRowError] = useState(null);

  // Filters apply after a short pause in typing; a new filter starts at page 1.
  // Returning the same object when nothing changed avoids a second load.
  useEffect(() => {
    const timer = setTimeout(
      () =>
        setQuery((q) =>
          q.q === filters.q && q.role === filters.role && q.status === filters.status ? q : { ...filters, page: 1 }
        ),
      300
    );
    return () => clearTimeout(timer);
  }, [filters]);

  // Results remember which request they answer; until the current one
  // arrives the table shows as loading.
  const [reloads, setReloads] = useState(0);
  const requestKey = JSON.stringify([query, reloads]);
  const load = useCallback(() => setReloads((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    usersApi
      .list({ ...query, pageSize: PAGE_SIZE })
      .then((data) => !cancelled && setResult({ users: data.users, total: data.total, key: requestKey, error: null }))
      .catch((error) => !cancelled && setResult({ users: [], total: 0, key: requestKey, error }));
    return () => {
      cancelled = true;
    };
  }, [query, requestKey]);
  const loading = result.key !== requestKey;

  async function toggle(user) {
    setRowError(null);
    setNotice(null);
    try {
      const { user: updated } = await usersApi.setActive(user.id, !user.isActive);
      setResult((r) => ({ ...r, users: r.users.map((u) => (u.id === updated.id ? updated : u)) }));
      setNotice(`${updated.fullName} is now ${updated.isActive ? 'active' : 'inactive'}.`);
    } catch (error) {
      setRowError(error);
    }
  }

  const update = (field) => (e) => setFilters((f) => ({ ...f, [field]: e.target.value }));
  const first = result.total === 0 ? 0 : (query.page - 1) * PAGE_SIZE + 1;
  const last = Math.min(query.page * PAGE_SIZE, result.total);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Users</h1>
          <p className="page-sub">Find accounts, create organizers and judges, and switch accounts on or off.</p>
        </div>
        {!showCreate && (
          <button type="button" className="btn btn-primary" onClick={() => setShowCreate(true)}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            New organizer or judge
          </button>
        )}
      </div>

      {showCreate && (
        <CreateStaffForm
          onCancel={() => setShowCreate(false)}
          onCreated={(created) => {
            setShowCreate(false);
            setNotice(`${ROLE_NAMES[created.role]} account created for ${created.fullName}.`);
            load();
          }}
        />
      )}

      {notice && <SavedNote>{notice}</SavedNote>}
      <ErrorAlert error={rowError} />

      <form role="search" className="filters" onSubmit={(e) => e.preventDefault()}>
        <div className="field field-search">
          <label htmlFor="f-q" className="field-label">
            Search
          </label>
          <input id="f-q" type="search" className="input" placeholder="Name or email" value={filters.q} onChange={update('q')} />
        </div>
        <SelectField label="Role" value={filters.role} onChange={update('role')}>
          <option value="">All roles</option>
          {Object.entries(ROLE_NAMES).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </SelectField>
        <SelectField label="Status" value={filters.status} onChange={update('status')}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </SelectField>
      </form>

      <ErrorAlert error={result.error} />

      <div className="table-box">
        <table className="table" aria-busy={loading}>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Role</th>
              <th scope="col">Status</th>
              <th scope="col">Joined</th>
              <th scope="col" className="num">
                Account
              </th>
            </tr>
          </thead>
          <tbody>
            {result.users.map((u) => (
              <tr key={u.id}>
                <td>
                  <div className="cell-name">{u.fullName}</div>
                  <div className="cell-sub">{u.email}</div>
                </td>
                <td>{ROLE_NAMES[u.role]}</td>
                <td>
                  <span className={`badge ${u.isActive ? 'badge-active' : 'badge-inactive'}`}>{u.isActive ? 'Active' : 'Inactive'}</span>
                </td>
                <td style={{ whiteSpace: 'nowrap', color: 'var(--ink-soft)' }}>{formatDate(u.createdAt)}</td>
                <td className="num">
                  {u.id === me.id ? (
                    <span className="cell-sub">You</span>
                  ) : (
                    <button
                      type="button"
                      className={`btn btn-small ${u.isActive ? 'btn-danger-outline' : 'btn-outline'}`}
                      onClick={() => toggle(u)}
                      aria-label={`${u.isActive ? 'Deactivate' : 'Activate'} ${u.fullName}`}
                    >
                      {u.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {!loading && result.users.length === 0 && !result.error && (
              <tr>
                <td colSpan={5} className="empty">
                  No users match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="pager">
        <span>{loading ? 'Loading…' : `Showing ${first}–${last} of ${result.total} users`}</span>
        <div>
          <button
            type="button"
            className="btn btn-plain btn-small"
            disabled={query.page <= 1 || loading}
            onClick={() => setQuery((q) => ({ ...q, page: q.page - 1 }))}
          >
            Previous
          </button>
          <button
            type="button"
            className="btn btn-plain btn-small"
            disabled={last >= result.total || loading}
            onClick={() => setQuery((q) => ({ ...q, page: q.page + 1 }))}
          >
            Next
          </button>
        </div>
      </div>
    </>
  );
}
