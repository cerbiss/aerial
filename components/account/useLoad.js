'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Runs `fetcher()` (a function that returns a promise) when the component appears and again whenever
 * one of `deps` changes, as long as `enabled` is true.
 * Returns { data, error, loading, reload }:
 *   data     the last answer that arrived (kept while a newer one is on its way)
 *   error    the error of the latest try, or null
 *   loading  true while a request is in flight
 *   reload() asks again and returns a promise that settles when the new state is in place
 * An answer that arrives after a newer request was started is ignored.
 */
export function useLoad(fetcher, deps = [], enabled = true) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const latest = useRef(fetcher);
  const seq = useRef(0);
  useEffect(() => { latest.current = fetcher; });

  const reload = useCallback(() => {
    const mine = ++seq.current;
    setState(s => ({ ...s, error: null, loading: true }));
    return latest.current().then(
      data => { if (mine === seq.current) setState({ data, error: null, loading: false }); },
      error => { if (mine === seq.current) setState(s => ({ ...s, error, loading: false })); },
    );
  }, []);

  useEffect(() => { if (enabled) reload(); }, [enabled, reload, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, reload };
}

/** `value`, but only after it has stopped changing for `ms` (for search boxes). */
export function useDebounced(value, ms = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
}
