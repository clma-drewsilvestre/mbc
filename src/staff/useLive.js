import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

// Load rows with `query()` and reload whenever any of `tables` change (Supabase Realtime),
// with a slow fallback refresh in case the realtime connection drops.
export function useLive(tables, query, fallbackMs = 20000) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const q = useRef(query); q.current = query;

  const reload = useCallback(async () => {
    const { data, error } = await q.current();
    if (error) setError(error.message); else { setRows(data); setError(''); }
  }, []);

  useEffect(() => {
    reload();
    const ch = supabase.channel('live-' + tables.join('-') + Math.random().toString(36).slice(2));
    tables.forEach((t) => ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => reload()));
    ch.subscribe();
    const iv = setInterval(reload, fallbackMs);
    return () => { supabase.removeChannel(ch); clearInterval(iv); };
  }, [reload, tables.join(',')]); // eslint-disable-line

  return { rows, error, reload };
}

// Midnight today in Manila, as an ISO timestamp.
export function manilaMidnightISO() {
  const ymd = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  return new Date(ymd + 'T00:00:00+08:00').toISOString();
}
