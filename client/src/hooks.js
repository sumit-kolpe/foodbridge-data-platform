import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

/**
 * Load GET `path` whenever it changes. Pass null to skip loading.
 * Returns { data, meta, timing, loading, error, reload }.
 */
export function useApi(path) {
  const [state, setState] = useState({ data: null, meta: null, timing: null, loading: !!path, error: null });
  const latest = useRef(path);

  const load = useCallback(async () => {
    if (!path) return;
    latest.current = path;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const res = await api.get(path);
      if (latest.current === path) {
        setState({ data: res.data, meta: res.meta || null, timing: res.timing, loading: false, error: null });
      }
    } catch (error) {
      if (latest.current === path) setState((s) => ({ ...s, loading: false, error }));
    }
  }, [path]);

  useEffect(() => {
    load();
  }, [load]);

  return { ...state, reload: load };
}

/** Clock of the API (starts at the data snapshot), refreshed once a minute. */
export function useApiClock() {
  // undefined = still connecting, null = API unreachable, string = API clock
  const [asOf, setAsOf] = useState(undefined);
  useEffect(() => {
    let alive = true;
    const tick = () => api.get('/health')
      .then((r) => alive && setAsOf(r.as_of))
      .catch(() => alive && setAsOf(null));
    tick();
    const id = setInterval(tick, 60000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  return asOf;
}
