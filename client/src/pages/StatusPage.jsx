// Diagnostic page (/status): proves the client reaches the API and the database.
import { useEffect, useState } from 'react';
import { api } from '../api/apiClient';

export function StatusPage() {
  const [state, setState] = useState({ loading: true, health: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    api
      .get('/health', { signal: controller.signal })
      .then((health) => setState({ loading: false, health, error: null }))
      .catch((error) => {
        if (error.name !== 'AbortError') setState({ loading: false, health: null, error });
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

  return (
    <main className="content">
      <h1>Eventide status</h1>
      <p>API: {state.health.status === 'ok' ? 'connected' : 'unavailable'}</p>
    </main>
  );
}
