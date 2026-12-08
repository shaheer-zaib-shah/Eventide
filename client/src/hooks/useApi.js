// Loads data for a page and reloads it when `key` changes or reload() is
// called. Each result remembers which request it answers, so `loading` is
// true until the latest request is back (older answers are ignored).
import { useCallback, useEffect, useRef, useState } from 'react';

export function useApi(load, key = null) {
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  const [reloads, setReloads] = useState(0);
  const requestKey = JSON.stringify([key, reloads]);
  const [result, setResult] = useState({ key: null, data: null, error: null });

  useEffect(() => {
    let cancelled = false;
    loadRef
      .current()
      .then((data) => !cancelled && setResult({ key: requestKey, data, error: null }))
      .catch((error) => !cancelled && setResult({ key: requestKey, data: null, error }));
    return () => {
      cancelled = true;
    };
  }, [requestKey]);

  const reload = useCallback(() => setReloads((n) => n + 1), []);
  const setData = useCallback(
    (update) => setResult((r) => ({ ...r, data: typeof update === 'function' ? update(r.data) : update })),
    []
  );

  return { data: result.data, error: result.error, loading: result.key !== requestKey, reload, setData };
}
