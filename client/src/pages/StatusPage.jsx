// Temporary start page for Module 0: proves the client reaches the API and the
// database. Replaced by the login page and role home pages in Module 1.
import { useEffect, useState } from 'react';
import { api } from '../api/apiClient';

export function StatusPage() {
  const [state, setState] = useState({ loading: true, convention: null, health: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api.get('/settings/convention', { signal: controller.signal }),
      api.get('/health', { signal: controller.signal }),
    ])
      .then(([settings, health]) =>
        setState({ loading: false, convention: settings.convention, health, error: null })
      )
      .catch((error) => {
        if (error.name !== 'AbortError') setState({ loading: false, convention: null, health: null, error });
      });
    return () => controller.abort();
  }, []);

  if (state.loading) return <p>Connecting to Eventide…</p>;

  if (state.error) {
    return (
      <div role="alert">
        <h1>Eventide is not reachable</h1>
        <p>{state.error.message}</p>
        {state.error.requestId && <p>Reference: {state.error.requestId}</p>}
      </div>
    );
  }

  const { convention, health } = state;
  return (
    <main>
      <h1>Eventide</h1>
      <p>
        {convention.name}: {convention.startsOn} to {convention.endsOn}
      </p>
      <p>API: {health.status === 'ok' ? 'connected' : 'unavailable'}</p>
    </main>
  );
}
