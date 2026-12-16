import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Field, Input, Button, Spinner, ErrorNote } from '../components/ui';

const DOW = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [7, 'Sun']];
const NUM = [
  ['studio_rate', 'Studio rate per hour (₱)'], ['studio_min_hours', 'Minimum hours'], ['studio_max_hours', 'Maximum hours'],
  ['studio_credit', 'Drink credit per booking (₱)'], ['studio_open_hour', 'Opens at (hour, 0–23)'],
  ['studio_close_hour', 'Closes at (hour, 0–23)'], ['house_guest_pct', 'Studio guest discount (%)'],
];

export default function Settings() {
  const [s, setS] = useState(null);
  const [tiers, setTiers] = useState([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    supabase.from('mbc_settings').select('*').eq('id', 1).single().then(({ data }) => setS(data));
    supabase.from('mbc_membership_tiers').select('*').order('sort').then(({ data }) => setTiers(data || []));
  }, []);

  async function saveSettings(patch) {
    setErr(''); setMsg('');
    const next = { ...s, ...patch };
    const { error } = await supabase.from('mbc_settings').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', 1);
    if (error) setErr(error.message); else { setS(next); setMsg('Saved.'); }
  }
  async function saveTier(t) {
    setErr(''); setMsg('');
    const { error } = await supabase.from('mbc_membership_tiers')
      .update({ name: t.name, price: Number(t.price), discount_pct: Number(t.discount_pct), perks: t.perks, active: t.active }).eq('id', t.id);
    if (error) setErr(error.message); else setMsg('Membership saved.');
  }

  if (!s) return <Spinner />;

  return (
    <div className="p-4 max-w-xl">
      <ErrorNote>{err}</ErrorNote>
      {msg && <div className="text-emerald-300 text-sm mb-3">{msg}</div>}

      <section className="rounded-2xl border border-line bg-roast p-4 mb-5">
        <div className="flex items-center justify-between">
          <div>
            <b>Remote ordering</b>
            <p className="text-sm text-cream/55">Pause it when the bar is too busy or closed.</p>
          </div>
          <button onClick={() => saveSettings({ ordering_open: !s.ordering_open })}
            className={`px-4 py-2 rounded-lg text-sm font-bold ${s.ordering_open ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
            {s.ordering_open ? 'OPEN' : 'PAUSED'}
          </button>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-roast p-4 mb-5">
        <b>Studio</b>
        <div className="grid grid-cols-2 gap-x-3 mt-3">
          {NUM.map(([k, label]) => (
            <Field key={k} label={label}>
              <Input value={s[k]} inputMode="numeric" onChange={(e) => setS({ ...s, [k]: e.target.value.replace(/\D/g, '') })} />
            </Field>
          ))}
        </div>
        <div className="text-[11px] tracking-[0.15em] uppercase text-cream/60 mb-1.5">Open days</div>
        <div className="flex gap-1.5 mb-4">
          {DOW.map(([n, l]) => {
            const on = s.studio_days.includes(n);
            return (
              <button key={n} onClick={() => setS({ ...s, studio_days: on ? s.studio_days.filter((d) => d !== n) : [...s.studio_days, n].sort() })}
                className={`flex-1 py-2 rounded-lg text-xs font-semibold ${on ? 'bg-accent text-espresso' : 'border border-line text-cream/50'}`}>{l}</button>
            );
          })}
        </div>
        <Button onClick={() => saveSettings(Object.fromEntries([...NUM.map(([k]) => [k, Number(s[k])]), ['studio_days', s.studio_days]]))}>Save studio settings</Button>
      </section>

      {tiers.map((t, i) => (
        <section key={t.id} className="rounded-2xl border border-line bg-roast p-4 mb-5">
          <b>Membership · {t.name}</b>
          <div className="grid grid-cols-2 gap-x-3 mt-3">
            <Field label="Name"><Input value={t.name} onChange={(e) => setTiers(tiers.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} /></Field>
            <Field label="Price (₱)"><Input value={t.price} inputMode="numeric" onChange={(e) => setTiers(tiers.map((x, j) => j === i ? { ...x, price: e.target.value.replace(/\D/g, '') } : x))} /></Field>
            <Field label="Drink discount (%)"><Input value={t.discount_pct} inputMode="numeric" onChange={(e) => setTiers(tiers.map((x, j) => j === i ? { ...x, discount_pct: e.target.value.replace(/\D/g, '') } : x))} /></Field>
            <Field label="Selling">
              <button onClick={() => setTiers(tiers.map((x, j) => j === i ? { ...x, active: !x.active } : x))}
                className={`w-full py-3 rounded-xl text-sm font-semibold ${t.active ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'}`}>{t.active ? 'Yes' : 'No'}</button>
            </Field>
          </div>
          <Field label="Perks (one per line)">
            <textarea rows={4} value={t.perks.join('\n')} onChange={(e) => setTiers(tiers.map((x, j) => j === i ? { ...x, perks: e.target.value.split('\n') } : x))}
              className="w-full bg-roast border border-line rounded-xl px-3.5 py-3 text-cream" />
          </Field>
          <Button onClick={() => saveTier({ ...t, perks: t.perks.map((p) => p.trim()).filter(Boolean) })}>Save membership</Button>
        </section>
      ))}
    </div>
  );
}
