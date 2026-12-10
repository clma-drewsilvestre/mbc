import { useEffect, useState } from 'react';
import { supabase } from './supabase';

export const TIERS = [
  ['entry', 'Entry', 'where every climb begins'],
  ['core', 'Core', 'the daily drivers'],
  ['signature', 'Signature', 'the house favorites'],
  ['premium', 'Premium', 'for the ones who close'],
];

export function useMenu() {
  const [state, setState] = useState({ menu: null, settings: null, error: '' });
  useEffect(() => {
    let live = true;
    Promise.all([
      supabase.from('mbc_menu_items').select('*').order('sort'),
      supabase.from('mbc_settings').select('*').eq('id', 1).single(),
    ]).then(([m, s]) => {
      if (!live) return;
      if (m.error || s.error) setState({ menu: [], settings: null, error: 'The menu could not load. Check your connection and refresh.' });
      else setState({ menu: m.data, settings: s.data, error: '' });
    });
    return () => { live = false; };
  }, []);
  return state;
}
