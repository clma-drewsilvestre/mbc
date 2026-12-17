import { useEffect, useState } from 'react';
import { supabase, rpc } from '../lib/supabase';
import { peso, fmtTime, fmtDate } from '../lib/format';
import { load, save } from '../lib/store';
import { Spinner, ErrorNote, Input } from '../components/ui';
import { getPrinter, sendToRawBT, buildCloseTicket } from './printer';

// End of day: open with a starting cash float, log cash in/out, count the drawer, close.
// The close saves a snapshot (Z-report) that can be viewed and reprinted later.

const DENOMS = [1000, 500, 200, 100, 50, 20, 10, 5, 1];

export default function Close() {
  const [shift, setShift] = useState(undefined); // undefined = loading, null = no open day
  const [sum, setSum] = useState(null);
  const [history, setHistory] = useState([]);
  const [viewing, setViewing] = useState(null);  // a closed report to show
  const [err, setErr] = useState('');

  async function refresh() {
    setErr('');
    const [{ data: open, error: e1 }, { data: past }] = await Promise.all([
      supabase.from('mbc_shifts').select('*').eq('status', 'open').maybeSingle(),
      supabase.from('mbc_shifts').select('id, opened_at, closed_at, counted_cash, expected_cash, over_short, report')
        .eq('status', 'closed').order('closed_at', { ascending: false }).limit(30),
    ]);
    if (e1) { setErr(e1.message); return; }
    setShift(open || null);
    setHistory(past || []);
    if (open) {
      try { setSum(await rpc('mbc_shift_summary', { p_shift: open.id })); } catch (e) { setErr(e.message); }
    } else setSum(null);
  }

  useEffect(() => { refresh(); }, []);
  useEffect(() => {
    if (!shift) return;
    const iv = setInterval(refresh, 30000);
    return () => clearInterval(iv);
  }, [shift?.id]); // eslint-disable-line

  if (viewing) return <ReportView r={viewing} onBack={() => setViewing(null)} />;
  if (shift === undefined) return err ? <div className="p-4"><ErrorNote>{err}</ErrorNote></div> : <Spinner />;

  return (
    <div className="p-4 max-w-3xl">
      <ErrorNote>{err}</ErrorNote>
      {shift ? (
        sum ? <OpenDay shift={shift} sum={sum} onChange={refresh} onClosed={(r) => { setViewing(r); refresh(); }} /> : <Spinner />
      ) : (
        <OpenForm lastFloat={history[0]?.report?.opening_float} onOpened={refresh} />
      )}

      {history.length > 0 && (
        <div className="mt-8">
          <h3 className="font-serif text-xl font-bold text-accent mb-2">Past closes</h3>
          <div className="divide-y divide-line rounded-xl border border-line">
            {history.map((h) => (
              <button key={h.id} onClick={() => setViewing(h.report)} className="w-full flex items-center justify-between px-3 py-2.5 text-sm text-left">
                <span>{fmtDate(h.closed_at)} · {fmtTime(h.closed_at)}</span>
                <span className="flex gap-3 items-baseline">
                  <span className="text-cream/60">{peso(h.report?.drinks_cash + h.report?.qr_total || 0)} sales</span>
                  <Diff d={h.over_short} small />
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
function OpenForm({ lastFloat, onOpened }) {
  const [float, setFloat] = useState(String(load('mbc.lastFloat', lastFloat ?? 1000)));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function open() {
    setErr(''); setBusy(true);
    try {
      await rpc('mbc_open_shift', { p_float: Number(float || 0) });
      save('mbc.lastFloat', Number(float || 0));
      onOpened();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  return (
    <div className="rounded-2xl border border-line bg-roast p-5">
      <h2 className="font-serif text-3xl font-extrabold gold-text">Open the day</h2>
      <p className="text-sm text-cream/60 mt-1">Count the cash in the drawer before the first sale (your change fund).</p>
      <label className="block mt-4 text-[11px] tracking-[0.15em] uppercase text-cream/60">Starting cash (₱)</label>
      <Input value={float} onChange={(e) => setFloat(e.target.value.replace(/\D/g, ''))} inputMode="numeric" className="mt-1.5 text-2xl font-bold !w-48" />
      <ErrorNote>{err}</ErrorNote>
      <button onClick={open} disabled={busy || float === ''} className="mt-4 w-full rounded-xl py-4 text-lg font-extrabold gold-fill disabled:opacity-40">
        {busy ? 'Opening…' : `Open the day with ${peso(Number(float || 0))}`}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
function OpenDay({ shift, sum, onChange, onClosed }) {
  const [counts, setCounts] = useState({});
  const [typed, setTyped] = useState('');
  const [mode, setMode] = useState('count'); // count | type
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const counted = mode === 'count'
    ? DENOMS.reduce((s, d) => s + d * Number(counts[d] || 0), 0)
    : Number(typed || 0);
  const hasCount = mode === 'count' ? Object.values(counts).some((v) => v !== '' && v != null) : typed !== '';
  const diff = counted - sum.expected_cash;

  async function close() {
    setErr('');
    const warn = [];
    if (sum.open_on_bar) warn.push(`${sum.open_on_bar} order(s) are still on the bar.`);
    if (sum.unpaid_count) warn.push(`${sum.unpaid_count} order(s) are still waiting for payment (${peso(sum.unpaid_amount)}) and won't be counted.`);
    const msg = `${warn.join('\n')}${warn.length ? '\n\n' : ''}Close the day with ${peso(counted)} counted (${diff === 0 ? 'balanced' : diff > 0 ? `${peso(diff)} over` : `${peso(-diff)} short`})?`;
    if (!confirm(msg)) return;
    setBusy(true);
    try {
      const r = await rpc('mbc_close_shift', {
        p_counted: counted, p_note: note,
        p_denoms: mode === 'count' ? Object.fromEntries(Object.entries(counts).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v)])) : null,
      });
      onClosed(r);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  return (
    <div>
      <div className="flex items-baseline justify-between flex-wrap gap-2">
        <h2 className="font-serif text-3xl font-extrabold gold-text">Today</h2>
        <span className="text-sm text-cream/55">Open since {fmtTime(shift.opened_at)}{sum.opened_by ? ` · ${sum.opened_by}` : ''} · <button onClick={onChange} className="underline">Refresh</button></span>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3">
        <Stat label="Cups sold" value={sum.cups} sub={`${sum.orders} orders · ${sum.walkin_orders} walk-in`} />
        <Stat label="Cash sales" value={peso(sum.drinks_cash)} />
        <Stat label="QR Ph (all)" value={peso(sum.qr_total)} sub="match with the soundbox" />
        <Stat label="Should be in drawer" value={peso(sum.expected_cash)} gold />
      </div>

      {(sum.open_on_bar > 0 || sum.unpaid_count > 0) && (
        <div className="mt-3 rounded-xl border border-gold/40 bg-gold/10 px-3 py-2 text-sm text-gold">
          {sum.open_on_bar > 0 && <div>{sum.open_on_bar} order(s) still on the bar.</div>}
          {sum.unpaid_count > 0 && <div>{sum.unpaid_count} order(s) waiting for payment ({peso(sum.unpaid_amount)}) — not counted until paid.</div>}
        </div>
      )}

      <CashMoves sum={sum} onChange={onChange} />

      {/* ---- Count the drawer ---- */}
      <div className="mt-5 rounded-2xl border border-line bg-roast p-4">
        <div className="flex items-baseline justify-between">
          <h3 className="font-serif text-xl font-bold text-accent">Count the drawer</h3>
          <button onClick={() => setMode(mode === 'count' ? 'type' : 'count')} className="text-xs text-cream/55 underline">
            {mode === 'count' ? 'Type the total instead' : 'Count by bills & coins'}
          </button>
        </div>
        {mode === 'count' ? (
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mt-3">
            {DENOMS.map((d) => (
              <label key={d} className="rounded-xl border border-line bg-espresso p-2 text-center">
                <span className="block text-xs text-cream/60">₱{d.toLocaleString()} × </span>
                <input value={counts[d] ?? ''} inputMode="numeric" placeholder="0"
                  onChange={(e) => setCounts({ ...counts, [d]: e.target.value.replace(/\D/g, '') })}
                  className="w-full bg-transparent text-center text-xl font-bold outline-none" />
                <span className="block text-[11px] text-cream/40">{counts[d] ? peso(d * Number(counts[d])) : ' '}</span>
              </label>
            ))}
          </div>
        ) : (
          <Input value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="Total cash counted" className="mt-3 text-2xl font-bold" />
        )}

        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <div><div className="text-[10px] uppercase tracking-[0.15em] text-cream/55">Counted</div><div className="font-serif text-2xl font-bold">{peso(counted)}</div></div>
          <div><div className="text-[10px] uppercase tracking-[0.15em] text-cream/55">Expected</div><div className="font-serif text-2xl font-bold">{peso(sum.expected_cash)}</div></div>
          <div><div className="text-[10px] uppercase tracking-[0.15em] text-cream/55">Difference</div>{hasCount ? <Diff d={diff} /> : <div className="text-cream/40 text-2xl">—</div>}</div>
        </div>

        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional) — e.g. why it's short" maxLength={300} className="mt-4" />
        <ErrorNote>{err}</ErrorNote>
        <button onClick={close} disabled={busy || !hasCount} className="mt-3 w-full rounded-xl py-4 text-lg font-extrabold gold-fill disabled:opacity-40">
          {busy ? 'Closing…' : 'Close the day & print Z-report'}
        </button>
        <PrintBtn r={{ ...sum, status: 'open' }} label="Print a mid-day report (X-report)" ghost />
      </div>
    </div>
  );
}

function CashMoves({ sum, onChange }) {
  const [dir, setDir] = useState('out');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function add() {
    setErr(''); setBusy(true);
    try {
      await rpc('mbc_add_cash_move', { p_amount: (dir === 'out' ? -1 : 1) * Number(amount || 0), p_reason: reason });
      setAmount(''); setReason(''); onChange();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  return (
    <div className="mt-5 rounded-2xl border border-line bg-roast p-4">
      <h3 className="font-serif text-xl font-bold text-accent">Cash in / out of the drawer</h3>
      <p className="text-xs text-cream/50">E.g. paid for ice from the drawer, or added change.</p>
      {sum.cash_moves.length > 0 && (
        <div className="mt-2 text-sm divide-y divide-line">
          {sum.cash_moves.map((m, i) => (
            <div key={i} className="flex justify-between py-1.5">
              <span>{m.reason} <span className="text-cream/40 text-xs">· {fmtTime(m.at)}{m.by ? ` · ${m.by}` : ''}</span></span>
              <b className={m.amount < 0 ? 'text-red-300' : 'text-emerald-300'}>{m.amount < 0 ? '−' : '+'}{peso(Math.abs(m.amount))}</b>
            </div>
          ))}
        </div>
      )}
      <div className="mt-3 flex gap-2 flex-wrap">
        <div className="flex rounded-xl border border-line overflow-hidden">
          {[['out', 'Out'], ['in', 'In']].map(([v, l]) => (
            <button key={v} onClick={() => setDir(v)} className={`px-4 text-sm font-semibold ${dir === v ? 'bg-accent text-espresso' : 'text-cream/60'}`}>{l}</button>
          ))}
        </div>
        <Input value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="₱" className="!w-24" />
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What for?" maxLength={120} className="flex-1 !w-auto min-w-40" />
        <button onClick={add} disabled={busy || !amount || !reason.trim()} className="px-4 rounded-xl border border-accent/50 text-accent text-sm font-semibold disabled:opacity-40">Add</button>
      </div>
      <ErrorNote>{err}</ErrorNote>
    </div>
  );
}

// ---------------------------------------------------------------------------
function ReportView({ r, onBack }) {
  return (
    <div className="p-4 max-w-xl">
      <button onClick={onBack} className="text-sm text-cream/60 underline mb-3">← Back</button>
      <div className="rounded-2xl border border-line bg-roast p-5">
        <div className="text-center">
          <div className="text-xs tracking-[0.25em] text-cream/55">Z-REPORT</div>
          <h2 className="font-serif text-3xl font-extrabold gold-text">{fmtDate(r.closed_at || r.opened_at)}</h2>
          <div className="text-xs text-cream/50">{fmtTime(r.opened_at)}{r.opened_by ? ` ${r.opened_by}` : ''} → {r.closed_at ? `${fmtTime(r.closed_at)}${r.closed_by ? ` ${r.closed_by}` : ''}` : 'open'}</div>
          <div className="mt-4"><Diff d={r.over_short} big /></div>
          <div className="text-sm text-cream/60">Counted {peso(r.counted_cash)} · Expected {peso(r.expected_cash)}</div>
        </div>

        <Section title="Cash drawer">
          <Row l="Starting cash" r={peso(r.opening_float)} />
          <Row l="+ Cash sales" r={peso(r.drinks_cash)} />
          {r.cash_moves.map((m, i) => <Row key={i} l={`${m.amount < 0 ? '−' : '+'} ${m.reason}`} r={peso(Math.abs(m.amount))} />)}
          <Row l="Expected" r={peso(r.expected_cash)} b />
          <Row l="Counted" r={peso(r.counted_cash)} b />
        </Section>
        <Section title="QR Ph — match with the soundbox">
          <Row l="Drinks" r={peso(r.drinks_qr)} />
          <Row l="Studio bookings" r={peso(r.studio_qr)} />
          <Row l="Memberships" r={peso(r.membership_qr)} />
          <Row l="Total QR Ph" r={peso(r.qr_total)} b />
        </Section>
        <Section title="Drinks">
          <Row l={`Orders (${r.walkin_orders} walk-in · ${r.online_orders} studio QR)`} r={r.orders} />
          <Row l="Cups" r={r.cups} />
          <Row l="Gross" r={peso(r.gross)} />
          {r.discounts > 0 && <Row l="Discounts" r={`−${peso(r.discounts)}`} />}
          {r.credit_redeemed > 0 && <Row l="Studio credit used" r={`−${peso(r.credit_redeemed)}`} />}
          {r.unpaid_count > 0 && <Row l={`Left unpaid (${r.unpaid_count})`} r={peso(r.unpaid_amount)} />}
          {r.by_drink.map((d) => <Row key={d.name} l={<span className="font-serif uppercase">{d.name}{d.hot ? <span className="normal-case text-cream/45 font-sans"> · {d.hot} hot</span> : ''}</span>} r={`${d.qty} · ${peso(d.amount)}`} />)}
        </Section>
        {r.cancelled.length > 0 && (
          <Section title={`Cancelled (${r.cancelled.length})`}>
            {r.cancelled.map((c) => (
              <div key={c.queue_no} className="py-1 text-sm">
                <div className="flex justify-between"><span>#{String(c.queue_no).padStart(3, '0')} {c.name}</span><span>{peso(c.total)}</span></div>
                <div className="text-xs text-cream/50">{c.reason || 'No reason given'}{c.by ? ` · ${c.by}` : ''}</div>
              </div>
            ))}
          </Section>
        )}
        {r.note && <p className="mt-4 text-sm text-gold">Note: {r.note}</p>}
        <PrintBtn r={r} label="🖨 Print Z-report" />
      </div>
    </div>
  );
}

function PrintBtn({ r, label, ghost }) {
  const p = getPrinter();
  if (!p.enabled) return <p className="mt-3 text-xs text-cream/40 text-center">Turn on the ticket printer on the Bar screen to print this.</p>;
  return (
    <button onClick={() => sendToRawBT(buildCloseTicket(r, p.width))}
      className={`mt-3 w-full rounded-xl py-3 font-semibold ${ghost ? 'border border-line text-cream/70' : 'border border-accent text-accent'}`}>{label}</button>
  );
}

function Section({ title, children }) {
  return (
    <div className="mt-5">
      <div className="text-[11px] font-semibold tracking-[0.2em] uppercase text-accent border-b border-line pb-1 mb-1">{title}</div>
      {children}
    </div>
  );
}
function Row({ l, r, b }) {
  return <div className={`flex justify-between py-0.5 text-sm ${b ? 'font-bold' : 'text-cream/80'}`}><span>{l}</span><span>{r}</span></div>;
}
function Stat({ label, value, sub, gold }) {
  return (
    <div className={`rounded-xl p-3 ${gold ? 'gold-fill' : 'border border-line bg-roast'}`}>
      <div className="text-[10px] uppercase tracking-[0.15em] opacity-70">{label}</div>
      <div className="font-serif text-2xl font-bold">{value}</div>
      {sub && <div className="text-[11px] opacity-60">{sub}</div>}
    </div>
  );
}
function Diff({ d, big, small }) {
  if (d == null) return null;
  const cls = d === 0 ? 'text-emerald-300' : d > 0 ? 'text-gold' : 'text-red-300';
  const txt = d === 0 ? 'Balanced' : d > 0 ? `${peso(d)} over` : `${peso(-d)} short`;
  return <span className={`font-serif font-bold ${cls} ${big ? 'text-4xl' : small ? 'text-sm' : 'text-2xl'}`}>{txt}</span>;
}
