import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, rpc } from '../lib/supabase';
import { useMenu, TIERS } from '../lib/useMenu';
import { peso, queueLabel } from '../lib/format';
import { DrinkPhoto } from '../lib/photos';
import { Spinner, ErrorNote, Input } from '../components/ui';
import { getPrinter, printOrder } from './printer';

// Walk-in orders rung up by the barista. Paid on the spot (cash or QR Ph),
// so the order goes straight into "To make" on the Bar screen.

const SWEET = ['Regular', 'Less sweet', 'No sugar'];
const lineKey = (l) => `${l.slug}|${l.temp}|${l.sweetness}`;

export default function Counter() {
  const { menu, settings, error } = useMenu();
  const [lines, setLines] = useState([]);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [showDisc, setShowDisc] = useState(false);
  const [memberCode, setMemberCode] = useState('');
  const [mobile, setMobile] = useState('');
  const [bookingCode, setBookingCode] = useState('');
  const [member, setMember] = useState(null);
  const [booking, setBooking] = useState(null);
  const [method, setMethod] = useState('cash');
  const [cash, setCash] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);
  const [dayOpen, setDayOpen] = useState(true);
  useEffect(() => {
    supabase.from('mbc_shifts').select('id').eq('status', 'open').maybeSingle().then(({ data, error: e }) => { if (!e) setDayOpen(!!data); });
  }, []);

  if (!menu) return error ? <div className="p-4"><ErrorNote>{error}</ErrorNote></div> : <Spinner />;

  // ---- cart ----
  function add(m) {
    setErr('');
    const l = { slug: m.slug, name: m.name, price: m.price, iced_only: m.iced_only, temp: 'iced', sweetness: 'Regular', qty: 1 };
    setLines((ls) => {
      const i = ls.findIndex((x) => lineKey(x) === lineKey(l));
      if (i < 0) return [...ls, l];
      return ls.map((x, j) => (j === i ? { ...x, qty: Math.min(20, x.qty + 1) } : x));
    });
  }
  // Change one line, then merge lines that became identical.
  function change(i, patch) {
    setLines((ls) => {
      const next = ls.map((x, j) => (j === i ? { ...x, ...patch } : x)).filter((x) => x.qty > 0);
      const merged = [];
      for (const l of next) {
        const m = merged.find((x) => lineKey(x) === lineKey(l));
        if (m) m.qty = Math.min(20, m.qty + l.qty); else merged.push({ ...l });
      }
      return merged;
    });
  }

  // ---- totals (preview; the server recalculates) ----
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const pct = Math.max(member?.ok ? member.discount_pct : 0, booking?.ok ? booking.discount_pct : 0);
  const discount = Math.round((subtotal * pct) / 100);
  const after = subtotal - discount;
  const credit = booking?.ok ? Math.min(booking.credit_left, after) : 0;
  const total = after - credit;
  const cashNum = Number(cash || 0);
  const change_ = method === 'cash' && cash !== '' ? cashNum - total : null;
  const canCharge = count > 0 && !busy && (total === 0 || method === 'qrph' || cash === '' || cashNum >= total);

  async function checkMember() {
    setErr(''); setMember(null);
    if (!memberCode.trim()) return;
    try { setMember(await rpc('mbc_check_member', { p_code: memberCode, p_mobile: mobile })); } catch (e) { setErr(e.message); }
  }
  async function checkBooking() {
    setErr(''); setBooking(null);
    if (!bookingCode.trim()) return;
    try { setBooking(await rpc('mbc_check_booking', { p_code: bookingCode })); } catch (e) { setErr(e.message); }
  }

  function reset() {
    setLines([]); setName(''); setNotes(''); setMemberCode(''); setMobile(''); setBookingCode('');
    setMember(null); setBooking(null); setMethod('cash'); setCash(''); setShowDisc(false); setErr(''); setDone(null);
  }

  async function charge() {
    setErr('');
    if (memberCode.trim() && mobile.replace(/\D/g, '').length < 10) return setErr('Enter the mobile number on the Gold membership.');
    setBusy(true);
    try {
      const o = await rpc('mbc_counter_order', {
        p: {
          name, notes, mobile,
          member_code: member?.ok ? memberCode : '',
          booking_code: booking?.ok ? bookingCode : '',
          payment_method: method,
          cash_tendered: method === 'cash' && cash !== '' ? cashNum : null,
          items: lines.map((l) => ({ slug: l.slug, temp: l.temp, sweetness: l.sweetness, qty: l.qty })),
        },
      });
      setDone(o);
      const p = getPrinter();
      // RawBT only opens from a tap, and this runs after the server answered, so on RawBT
      // the Done screen's Print button does it. The laptop print dialog can start here.
      if (p.enabled && p.autoOnPaid && p.method !== 'rawbt') printOrder(o, { openDrawer: o.payment_method === 'cash' });
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  if (done) return <Done o={done} onNext={reset} />;

  const quick = [...new Set([total, ...[100, 200, 500, 1000].filter((v) => v >= total)])].slice(0, 4);

  return (
    <div className="p-3 grid md:grid-cols-[1fr_340px] lg:grid-cols-[1fr_400px] gap-3 items-start">
      {/* ---------- Menu ---------- */}
      <div>
        {!dayOpen && (
          <Link to="/staff/close" className="block mb-2 rounded-xl border border-gold/40 bg-gold/10 px-3 py-2 text-sm text-gold">
            The day isn’t open yet — tap here to enter the starting cash before taking cash sales.
          </Link>
        )}
        {settings && !settings.ordering_open && (
          <p className="mb-2 text-xs text-cream/50">Studio QR ordering is paused — counter orders still work.</p>
        )}
        {TIERS.map(([key, label]) => {
          const items = menu.filter((m) => m.tier === key);
          if (!items.length) return null;
          return (
            <div key={key} className="mb-3">
              <div className="text-[10px] font-semibold tracking-[0.2em] uppercase text-accent mb-1.5">{label}</div>
              <div className="grid grid-cols-3 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-2">
                {items.map((m) => {
                  const inCart = lines.filter((l) => l.slug === m.slug).reduce((s, l) => s + l.qty, 0);
                  return (
                    <button key={m.slug} onClick={() => add(m)} disabled={!m.active}
                      className="relative rounded-xl border border-line bg-roast p-2 text-left active:scale-[.97] transition disabled:opacity-35">
                      {inCart > 0 && <span className="absolute top-1.5 right-1.5 z-10 min-w-6 h-6 px-1.5 rounded-full gold-fill grid place-items-center text-xs font-bold">{inCart}</span>}
                      <DrinkPhoto slug={m.slug} alt="" dim={!m.active} className="w-full aspect-square" />
                      <div className="font-serif font-extrabold uppercase text-sm leading-tight mt-1">{m.name}</div>
                      <div className="flex justify-between items-baseline text-xs">
                        <span className="text-cream/55 truncate mr-1">{m.active ? m.subtitle : 'Sold out'}</span>
                        <b className="text-accent shrink-0">{peso(m.price)}</b>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* ---------- Ticket ---------- */}
      <div className="rounded-2xl border border-line bg-roast/70 p-3 md:sticky md:top-14">
        <div className="flex justify-between items-baseline mb-2">
          <h2 className="font-serif text-xl font-extrabold gold-text">Walk-in order</h2>
          {lines.length > 0 && <button onClick={() => setLines([])} className="text-xs text-cream/45 underline">Clear</button>}
        </div>

        {!lines.length && <p className="text-sm text-cream/45 py-6 text-center">Tap drinks to add them.</p>}
        <div className="space-y-2 max-h-[38vh] overflow-y-auto">
          {lines.map((l, i) => (
            <div key={lineKey(l)} className="rounded-xl bg-espresso border border-line p-2">
              <div className="flex justify-between items-center">
                <b className="font-serif uppercase">{l.name}</b>
                <span className="text-sm">{peso(l.price * l.qty)}</span>
              </div>
              <div className="flex items-center gap-1.5 mt-1.5">
                {['iced', 'hot'].map((t) => (
                  <button key={t} disabled={t === 'hot' && l.iced_only} onClick={() => change(i, { temp: t })}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold uppercase disabled:opacity-25 ${l.temp === t ? 'bg-accent text-espresso' : 'border border-line text-cream/60'}`}>{t}</button>
                ))}
                <button onClick={() => change(i, { sweetness: SWEET[(SWEET.indexOf(l.sweetness) + 1) % 3] })}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${l.sweetness === 'Regular' ? 'border-line text-cream/60' : 'border-accent text-accent'}`}>
                  {l.sweetness}
                </button>
                <div className="ml-auto flex items-center rounded-lg border border-line">
                  <button className="w-9 h-8 text-lg" onClick={() => change(i, { qty: l.qty - 1 })} aria-label="Less">−</button>
                  <span className="w-6 text-center font-semibold">{l.qty}</span>
                  <button className="w-9 h-8 text-lg" onClick={() => change(i, { qty: Math.min(20, l.qty + 1) })} aria-label="More">+</button>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 mt-3">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (Walk-in)" maxLength={60} />
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Note for the bar" maxLength={200} />
        </div>

        <button onClick={() => setShowDisc(!showDisc)} className="mt-2 text-xs text-accent underline underline-offset-4">
          {showDisc ? 'Hide discounts' : 'Gold member / studio guest?'}
        </button>
        {showDisc && (
          <div className="mt-2 space-y-2 rounded-xl border border-line p-2">
            <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
              <Input value={memberCode} onChange={(e) => setMemberCode(e.target.value.toUpperCase())} placeholder="Gold code" className="uppercase" />
              <Input value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="Mobile" inputMode="tel" />
              <button onClick={checkMember} className="px-3 rounded-xl border border-accent/50 text-accent text-sm font-semibold">Apply</button>
            </div>
            {member && <p className="text-xs">{member.ok ? `✓ ${member.name} · ${member.tier} ${member.discount_pct}% off` : '✕ Code and mobile don’t match an active membership'}</p>}
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <Input value={bookingCode} onChange={(e) => setBookingCode(e.target.value.toUpperCase())} placeholder="Studio booking code" className="uppercase" />
              <button onClick={checkBooking} className="px-3 rounded-xl border border-accent/50 text-accent text-sm font-semibold">Apply</button>
            </div>
            {booking && <p className="text-xs">{booking.ok ? `✓ ${booking.name} · ${booking.discount_pct}% off · ${peso(booking.credit_left)} credit left` : '✕ No active booking with that code right now'}</p>}
          </div>
        )}

        <div className="mt-3 text-sm space-y-0.5">
          <Line l={`Subtotal · ${count} ${count === 1 ? 'cup' : 'cups'}`} r={peso(subtotal)} />
          {discount > 0 && <Line l={`Discount ${pct}%`} r={`−${peso(discount)}`} />}
          {credit > 0 && <Line l="Studio drink credit" r={`−${peso(credit)}`} />}
          <div className="flex justify-between items-baseline pt-1"><span className="font-semibold">Total</span><span className="font-serif text-3xl font-extrabold gold-text">{peso(total)}</span></div>
        </div>

        {total > 0 && (
          <>
            <div className="grid grid-cols-2 gap-2 mt-3">
              {[['cash', '💵 Cash'], ['qrph', '📱 QR Ph']].map(([v, l]) => (
                <button key={v} onClick={() => setMethod(v)}
                  className={`rounded-xl py-3 font-bold ${method === v ? 'gold-fill' : 'border border-line text-cream/70'}`}>{l}</button>
              ))}
            </div>
            {method === 'cash' ? (
              <div className="mt-2">
                <div className="flex gap-1.5 flex-wrap">
                  {quick.map((v) => (
                    <button key={v} onClick={() => setCash(String(v))}
                      className={`px-3 py-2 rounded-lg text-sm font-semibold border ${cashNum === v && cash !== '' ? 'border-accent text-accent' : 'border-line text-cream/70'}`}>
                      {v === total ? 'Exact' : peso(v)}
                    </button>
                  ))}
                  <Input value={cash} onChange={(e) => setCash(e.target.value.replace(/\D/g, ''))} placeholder="Cash received" inputMode="numeric" className="!w-36 flex-1" />
                </div>
                {change_ !== null && (
                  <p className={`mt-2 text-lg font-bold ${change_ < 0 ? 'text-red-300' : 'text-emerald-300'}`}>
                    {change_ < 0 ? `Short by ${peso(-change_)}` : `Change: ${peso(change_)}`}
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-2 text-xs text-gold">Guest scans the QR at the bar. Charge only after the soundbox announces {peso(total)}.</p>
            )}
          </>
        )}

        <ErrorNote>{err}</ErrorNote>
        <button onClick={charge} disabled={!canCharge}
          className="w-full mt-3 rounded-xl py-4 text-lg font-extrabold gold-fill disabled:opacity-40">
          {busy ? 'Saving…' : total === 0 && count > 0 ? 'Send to bar (covered by credit)' : `Charge ${peso(total)}`}
        </button>
      </div>
    </div>
  );
}

function Line({ l, r }) {
  return <div className="flex justify-between text-cream/75"><span>{l}</span><span>{r}</span></div>;
}

function Done({ o, onNext }) {
  const p = getPrinter();
  const change = o.payment_method === 'cash' && o.cash_tendered ? o.cash_tendered - o.total : null;
  return (
    <div className="p-6 max-w-md mx-auto text-center fade-in">
      <div className="text-sm text-cream/55 uppercase tracking-[0.2em]">Sent to the bar</div>
      <div className="font-serif text-7xl font-extrabold gold-text mt-2">{queueLabel(o.queue_no)}</div>
      <div className="text-xl font-semibold mt-1">{o.customer_name}</div>
      <div className="mt-4 text-cream/70">
        {o.payment_status === 'not_needed' ? 'Covered by studio credit'
          : `${peso(o.total)} paid by ${o.payment_method === 'cash' ? 'cash' : 'QR Ph'}`}
      </div>
      {change !== null && (
        <div className="mt-4 rounded-2xl border border-emerald-400/40 bg-emerald-400/10 py-4">
          <div className="text-xs uppercase tracking-[0.2em] text-emerald-300">Give change</div>
          <div className="font-serif text-5xl font-extrabold text-emerald-300">{peso(change)}</div>
        </div>
      )}
      <div className="grid gap-2 mt-6">
        {p.enabled ? (
          <button onClick={() => printOrder(o, { openDrawer: o.payment_method === 'cash' })}
            className={`rounded-xl py-3 font-semibold ${p.method === 'rawbt' ? 'gold-fill text-lg py-4' : 'border border-accent text-accent'}`}>
            🖨 {p.autoOnPaid && p.method !== 'rawbt' ? 'Print ticket again' : 'Print ticket'}
          </button>
        ) : (
          <p className="text-xs text-cream/45">The ticket printer is off on this device — turn it on in Bar → Ticket printer.</p>
        )}
        <button onClick={onNext} className="rounded-xl py-4 font-extrabold gold-fill text-lg">Next order</button>
      </div>
    </div>
  );
}
