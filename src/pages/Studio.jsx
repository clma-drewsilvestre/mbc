import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, rpc } from '../lib/supabase';
import { peso, hourLabel, manilaToday, addDays, isoDow } from '../lib/format';
import { load, save, rememberRecent } from '../lib/store';
import { Field, Input, Button, ErrorNote, Card, Row, Spinner } from '../components/ui';
import { Stepper } from './Menu';

const DAYS_AHEAD = 21;
const DOW = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function Studio() {
  const nav = useNavigate();
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState([]);
  const today = manilaToday();
  const days = useMemo(() => Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i)), [today]);
  const [day, setDay] = useState(null);
  const [start, setStart] = useState(null);
  const [hours, setHours] = useState(2);
  const saved = load('mbc.me', {});
  const [f, setF] = useState({ name: saved.name || '', mobile: saved.mobile || '', email: '', guests: '', purpose: '' });
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    supabase.from('mbc_settings').select('*').eq('id', 1).single().then(({ data }) => {
      setS(data);
      if (data) setHours(data.studio_min_hours);
    });
    loadBusy();
  }, []); // eslint-disable-line

  async function loadBusy() {
    try { setBusy(await rpc('mbc_busy_slots', { p_from: today, p_to: addDays(today, DAYS_AHEAD) }) || []); }
    catch (e) { setErr(e.message); }
  }

  if (!s) return <Spinner />;

  const nowHourManila = Number(new Date().toLocaleString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', hour12: false }));
  const isOpenDay = (d) => s.studio_days.includes(isoDow(d));
  const takenHours = (d) => {
    const set = new Set();
    busy.filter((b) => b.day === d).forEach((b) => { for (let h = b.start_hour; h < b.end_hour; h++) set.add(h); });
    return set;
  };
  const taken = day ? takenHours(day) : new Set();
  // How many consecutive free hours from h (stops at a booking or closing time)
  const runFrom = (h) => { let n = 0; while (h + n < s.studio_close_hour && !taken.has(h + n)) n++; return n; };
  const startHours = [];
  for (let h = s.studio_open_hour; h + s.studio_min_hours <= s.studio_close_hour; h++) startHours.push(h);
  const startOk = (h) => !(day === today && h <= nowHourManila) && runFrom(h) >= s.studio_min_hours;
  const maxHours = start != null ? Math.min(s.studio_max_hours, runFrom(start)) : s.studio_min_hours;
  const amount = s.studio_rate * hours;

  function pickDay(d) { setDay(d); setStart(null); setHours(s.studio_min_hours); }
  function pickStart(h) { setStart(h); setHours(Math.max(s.studio_min_hours, Math.min(hours, Math.min(s.studio_max_hours, runFrom(h))))); }

  async function submit() {
    setErr('');
    if (!day || start == null) return setErr('Pick a date and start time.');
    if (!f.name.trim()) return setErr('Please enter your name.');
    if (f.mobile.replace(/\D/g, '').length < 10) return setErr('Please enter a valid mobile number.');
    setSending(true);
    try {
      const res = await rpc('mbc_create_booking', { p: { ...f, date: day, start_hour: start, hours } });
      save('mbc.me', { ...load('mbc.me', {}), name: f.name, mobile: f.mobile });
      rememberRecent('booking', res.id);
      nav(`/booking/${res.id}`);
    } catch (e) { setErr(e.message); loadBusy(); }
    finally { setSending(false); }
  }

  return (
    <section className="px-4 pt-5 fade-in">
      <h1 className="font-serif text-3xl font-extrabold gold-text">Book the Studio</h1>
      <p className="text-sm text-cream/60 mt-1">
        {peso(s.studio_rate)} per hour · minimum {s.studio_min_hours} hours · includes {peso(s.studio_credit)} in café drinks.
      </p>
      <p className="text-xs text-cream/45 mt-1">
        Open {DOW[s.studio_days[0]]}–{DOW[s.studio_days[s.studio_days.length - 1]]}, {hourLabel(s.studio_open_hour)} – {hourLabel(s.studio_close_hour)}.
        Studio guests also get {s.house_guest_pct}% off drinks during their booking.
      </p>

      <h2 className="text-[11px] tracking-[0.15em] uppercase text-cream/60 mt-6 mb-2">1 · Date</h2>
      <div className="flex gap-2 overflow-x-auto pb-2 -mx-4 px-4">
        {days.map((d) => {
          const open = isOpenDay(d);
          const date = new Date(d + 'T00:00:00Z');
          return (
            <button key={d} disabled={!open} onClick={() => pickDay(d)}
              className={`shrink-0 w-14 rounded-xl border py-2 text-center disabled:opacity-30 ${day === d ? 'bg-accent text-espresso border-accent' : 'border-line'}`}>
              <div className="text-[10px] uppercase tracking-wider">{DOW[isoDow(d)]}</div>
              <div className="text-lg font-bold leading-tight">{date.getUTCDate()}</div>
              <div className="text-[10px] uppercase">{date.toLocaleString('en', { month: 'short', timeZone: 'UTC' })}</div>
            </button>
          );
        })}
      </div>

      {day && (
        <>
          <h2 className="text-[11px] tracking-[0.15em] uppercase text-cream/60 mt-5 mb-2">2 · Start time</h2>
          <div className="grid grid-cols-3 gap-2">
            {startHours.map((h) => (
              <button key={h} disabled={!startOk(h)} onClick={() => pickStart(h)}
                className={`rounded-xl border py-2.5 text-sm font-semibold disabled:opacity-25 disabled:line-through ${start === h ? 'bg-accent text-espresso border-accent' : 'border-line'}`}>
                {hourLabel(h)}
              </button>
            ))}
          </div>
          {startHours.every((h) => !startOk(h)) && <p className="text-sm text-cream/55 mt-2">No free slots left on this day.</p>}
        </>
      )}

      {start != null && (
        <>
          <div className="flex items-center justify-between mt-5">
            <h2 className="text-[11px] tracking-[0.15em] uppercase text-cream/60">3 · Hours</h2>
            <Stepper qty={hours} setQty={(n) => setHours(Math.max(s.studio_min_hours, Math.min(maxHours, n)))} min={s.studio_min_hours} />
          </div>
          <p className="text-xs text-cream/50 mt-1 text-right">{hourLabel(start)} – {hourLabel(start + hours)}</p>

          <div className="mt-5">
            <Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></Field>
            <Field label="Mobile"><Input value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} inputMode="tel" placeholder="09XX XXX XXXX" autoComplete="tel" /></Field>
            <Field label="Email (optional)"><Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} type="email" autoComplete="email" /></Field>
            <Field label="Number of guests (optional)"><Input value={f.guests} onChange={(e) => setF({ ...f, guests: e.target.value.replace(/\D/g, '') })} inputMode="numeric" /></Field>
            <Field label="What's it for? (optional)"><Input value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} placeholder="e.g. podcast shoot, team workshop" maxLength={300} /></Field>
          </div>

          <Card>
            <Row label={`${hours} hours × ${peso(s.studio_rate)}`} value={peso(amount)} />
            <Row label="Café drink credit included" value={peso(s.studio_credit)} tone="text-emerald-300" />
            <div className="h-px bg-line my-2" />
            <Row label="Total" value={peso(amount)} bold />
          </Card>
        </>
      )}

      <ErrorNote>{err}</ErrorNote>
      {start != null && (
        <>
          <Button className="mt-4" onClick={submit} disabled={sending}>{sending ? 'Reserving…' : `Reserve & pay · ${peso(amount)}`}</Button>
          <p className="text-center text-xs text-cream/45 mt-2 mb-4">Your slot is held for 30 minutes while you pay by QR Ph.</p>
        </>
      )}
    </section>
  );
}
