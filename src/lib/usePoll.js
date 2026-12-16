import { useCallback, useEffect, useRef, useState } from 'react';
import { rpc } from './supabase';

// Fetch a record via RPC and refresh every few seconds while `keepGoing(data)` is true.
export function usePoll(fn, args, keepGoing, ms = 4000) {
  const [data, setData] = useState(undefined);
  const [error, setError] = useState('');
  const argsKey = JSON.stringify(args);
  const timer = useRef(null);

  const refresh = useCallback(async () => {
    try { const d = await rpc(fn, args); setData(d); setError(''); return d; }
    catch (e) { setError(e.message); return undefined; }
  }, [fn, argsKey]); // eslint-disable-line

  useEffect(() => {
    let live = true;
    async function tick() {
      const d = await refresh();
      if (live && (d === undefined || keepGoing(d))) timer.current = setTimeout(tick, document.hidden ? ms * 3 : ms);
    }
    tick();
    return () => { live = false; clearTimeout(timer.current); };
  }, [refresh]); // eslint-disable-line

  return { data, error, refresh };
}
