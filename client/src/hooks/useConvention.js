// Loads the convention name and dates (GET /api/settings/convention).
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/apiClient';

export function useConvention() {
  const [state, setState] = useState({ convention: null, error: null, loading: true });

  const load = useCallback((signal) => {
    return api
      .get('/settings/convention', { signal })
      .then(({ convention }) => setState({ convention, error: null, loading: false }))
      .catch((error) => {
        if (error.name !== 'AbortError') setState({ convention: null, error, loading: false });
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const setConvention = useCallback((convention) => setState({ convention, error: null, loading: false }), []);
  return { ...state, setConvention };
}
