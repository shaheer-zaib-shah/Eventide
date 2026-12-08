// Loads the platform settings (GET /api/settings): the seat-hold time.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/apiClient';

export function usePlatformSettings() {
  const [state, setState] = useState({ settings: null, error: null, loading: true });

  useEffect(() => {
    const controller = new AbortController();
    api
      .get('/settings', { signal: controller.signal })
      .then(({ settings }) => setState({ settings, error: null, loading: false }))
      .catch((error) => {
        if (error.name !== 'AbortError') setState({ settings: null, error, loading: false });
      });
    return () => controller.abort();
  }, []);

  const setSettings = useCallback((settings) => setState({ settings, error: null, loading: false }), []);
  return { ...state, setSettings };
}
