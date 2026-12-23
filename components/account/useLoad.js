'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Runs `fetcher()` (a function that returns a promise) when the component appears and again whenever
 * one of `deps` changes, as long as `enabled` is true.
 * Returns { data, error, loading, reload }:
 *   data     the last answer that arrived (kept while a newer one is on its way)
 *   error    the error of the latest try, or null
 *   loading  true while a request is in flight
 *   reload() asks again and returns a promise that settles when the new state is in place;
 *            reload({ quiet: true }) does it in the background: nothing dims, and a failure changes nothing
 * An answer that arrives after a newer request was started is ignored.
 */
export function useLoad(fetcher, deps = [], enabled = true) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const latest = useRef(fetcher);
  const seq = useRef(0);
  useEffect(() => { latest.current = fetcher; });

  const reload = useCallback(how => {
    const quiet = Boolean(how && how.quiet);
    const mine = ++seq.current;
    if (!quiet) setState(s => ({ ...s, error: null, loading: true }));
    return latest.current().then(
      data => { if (mine === seq.current) setState({ data, error: null, loading: false }); },
      error => { if (mine === seq.current && !quiet) setState(s => ({ ...s, error, loading: false })); },
    );
  }, []);

  useEffect(() => { if (enabled) reload(); }, [enabled, reload, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, reload };
}

/** Asks again in the background once a minute and whenever the tab is looked at again, while `on` is true. */
export function useFresh(reload, on = true) {
  useEffect(() => {
    if (!on) return undefined;
    const ask = () => { if (!document.hidden) reload({ quiet: true }); };
    const id = setInterval(ask, 60000);
    document.addEventListener('visibilitychange', ask);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', ask); };
  }, [reload, on]);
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
