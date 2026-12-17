import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { peso, queueLabel, fmtTime, fmtDate, minsAgo } from '../lib/format';
import { useLive, manilaMidnightISO } from './useLive';
import { Spinner, ErrorNote } from '../components/ui';
import { getPrinter, setPrinter, printOrder, printedIds, printBytes, buildTestTicket } from './printer';

// A short two-tone chime (no audio file needed). Browsers only allow sound after a tap,
// so the barista taps "Start shift" once.
let audioCtx = null;
function chime() {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;
  [880, 1320].forEach((f, i) => {
    const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
    o.frequency.value = f; o.type = 'sine';
    g.gain.setValueAtTime(0.0001, t + i * 0.18);
    g.gain.exponentialRampToValueAtTime(0.4, t + i * 0.18 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.35);
    o.connect(g).connect(audioCtx.destination); o.start(t + i * 0.18); o.stop(t + i * 0.18 + 0.4);
  });
}

export default function Bar() {
  const [soundOn, setSoundOn] = useState(!!audioCtx);
  const [printer, setPrinterState] = useState(getPrinter);
  const [printed, setPrinted] = useState(printedIds);
  const savePrinter = (p) => { setPrinter(p); setPrinterState(p); };
  // Called straight from a tap: RawBT only opens from a user tap.
  const print = (o) => { printOrder(o); setPrinted(printedIds()); };
  const [, tick] = useState(0);
  const orders = useLive(['mbc_orders'], () =>
    supabase.from('mbc_orders').select('*').gte('created_at', manilaMidnightISO()).order('created_at'));
  const pending = useLive(['mbc_bookings', 'mbc_members'], async () => {
    const [b, m] = await Promise.all([
      supabase.from('mbc_bookings').select('*').eq('status', 'pending_payment').order('created_at'),
      supabase.from('mbc_members').select('*, tier:mbc_membership_tiers(name)').eq('status', 'pending_payment').order('created_at'),
    ]);
    return { data: [...(b.data || []).map((x) => ({ ...x, kind: 'booking' })), ...(m.data || []).map((x) => ({ ...x, kind: 'member' }))], error: b.error || m.error };
  });

  // Chime when a new order or payment claim arrives.
  const seen = useRef(null);
  useEffect(() => {
    if (!orders.rows) return;
    const keys = new Set(orders.rows.map((o) => o.id + o.payment_status));
    if (seen.current && [...keys].some((k) => !seen.current.has(k))) chime();
    seen.current = keys;
  }, [orders.rows]);

  useEffect(() => { const iv = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(iv); }, []);

  async function update(id, patch) {
    const { error } = await supabase.from('mbc_orders').update(patch).eq('id', id);
    if (error) alert(error.message); else orders.reload();
  }

  if (!orders.rows) return orders.error ? <ErrorNote>{orders.error}</ErrorNote> : <Spinner />;

  const col = (st) => orders.rows.filter((o) => o.status === st);
  const done = orders.rows.filter((o) => o.status === 'completed').slice(-6).reverse();

  return (
    <div className="p-3">
      {!soundOn && (
        <button onClick={() => { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); chime(); setSoundOn(true); }}
          className="w-full mb-3 rounded-xl bg-gold text-espresso py-3 font-bold">
          🔔 Start shift — tap to turn on new-order sound
        </button>
      )}

      <PrinterBar printer={printer} save={savePrinter} />

      {pending.rows?.length > 0 && (
        <div className="mb-3 rounded-2xl border border-gold/40 bg-gold/5 p-3">
          <div className="text-xs font-semibold tracking-[0.15em] uppercase text-gold mb-2">Studio & membership payments</div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {pending.rows.map((p) => <PendingPayment key={p.kind + p.id} p={p} onDone={pending.reload} />)}
          </div>
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-3">
        <Column title="Awaiting payment" count={col('awaiting_payment').length} tone="text-gold">
          {col('awaiting_payment').map((o) => (
            <OrderCard key={o.id} o={o}>
              {o.payment_status === 'claimed'
                ? <div className="text-xs rounded-lg bg-gold/15 text-gold px-2 py-1.5 mb-2">Customer says paid{o.payment_ref ? ` · ref ${o.payment_ref}` : ''} — check the soundbox</div>
                : <div className="text-xs text-cream/45 mb-2">Not paid yet</div>}
              <div className="flex gap-2">
                <Btn onClick={() => {
                  const paidAt = new Date().toISOString();
                  update(o.id, { payment_status: 'paid', payment_method: 'qrph', paid_at: paidAt, status: 'making' });
                  if (printer.enabled && printer.autoOnPaid) print({ ...o, payment_status: 'paid', payment_method: 'qrph', paid_at: paidAt });
                }}>✓ {peso(o.total)} received</Btn>
                <Btn ghost onClick={() => {
                  const reason = prompt(`Cancel order ${queueLabel(o.queue_no)} (${o.customer_name})?\nWhy? (shows on the day-close report)`);
                  if (reason === null) return;
                  if (!reason.trim()) { alert('Please type a reason to cancel.'); return; }
                  update(o.id, { status: 'cancelled', cancel_reason: reason.trim() });
                }}>Cancel</Btn>
              </div>
            </OrderCard>
          ))}
        </Column>

        <Column title="To make" count={col('making').length} tone="text-accent">
          {col('making').map((o) => (
            <OrderCard key={o.id} o={o} big>
              <div className="flex gap-2">
                <Btn onClick={() => update(o.id, { status: 'ready', ready_at: new Date().toISOString() })}>Ready for pickup</Btn>
                {printer.enabled && <PrintBtn done={printed.has(o.id)} onClick={() => print(o)} />}
              </div>
            </OrderCard>
          ))}
        </Column>

        <Column title="Ready — call it out" count={col('ready').length} tone="text-emerald-300">
          {col('ready').map((o) => (
            <OrderCard key={o.id} o={o}>
              <div className="flex gap-2">
                <Btn onClick={() => update(o.id, { status: 'completed', completed_at: new Date().toISOString() })}>Picked up</Btn>
                {printer.enabled && <PrintBtn done={printed.has(o.id)} onClick={() => print(o)} />}
              </div>
            </OrderCard>
          ))}
          {done.length > 0 && (
            <div className="mt-4 text-xs text-cream/40">
              <div className="uppercase tracking-[0.15em] mb-1">Recently picked up</div>
              {done.map((o) => <div key={o.id}>{queueLabel(o.queue_no)} {o.customer_name} · {peso(o.total)}</div>)}
            </div>
          )}
        </Column>
      </div>
    </div>
  );
}

function PrintBtn({ done, onClick }) {
  return (
    <button onClick={onClick} title={done ? 'Print the ticket again' : 'Not printed yet'}
      className={`flex-none rounded-lg px-3 py-2.5 text-sm font-semibold ${done ? 'border border-line text-cream/60' : 'bg-gold text-espresso pulse'}`}>
      🖨 {done ? 'Reprint' : 'Print'}
    </button>
  );
}

function PrinterBar({ printer, save }) {
  const [open, setOpen] = useState(false);
  const set = (patch) => save({ ...printer, ...patch });
  return (
    <div className="mb-3 rounded-2xl border border-line bg-roast/60 text-sm">
      <button onClick={() => setOpen(!open)} className="w-full flex items-center justify-between px-3 py-2.5">
        <span>🖨 Ticket printer: <b className={printer.enabled ? 'text-emerald-300' : 'text-cream/50'}>{printer.enabled ? `On · ${printer.width}mm${printer.autoOnPaid ? ' · prints when paid' : ''}` : 'Off'}</b></span>
        <span className="text-cream/50">{open ? 'Close' : 'Set up'}</span>
      </button>
      {open && (
        <div className="px-3 pb-3 space-y-3 border-t border-line pt-3">
          <p className="text-xs text-cream/55">These settings are saved on this device only — set them up on each laptop or tablet that prints.</p>
          <Toggle label="Use the ticket printer" on={printer.enabled} set={(v) => set({ enabled: v })} />
          <div>
            <div className="mb-1.5">How this device prints</div>
            <div className="grid grid-cols-2 gap-1.5">
              {[['browser', 'Laptop / PC', 'Printer installed in Windows (USB or Bluetooth)'], ['rawbt', 'RawBT app', 'Android tablet + RawBT']].map(([v, l, d]) => (
                <button key={v} onClick={() => set({ method: v })}
                  className={`rounded-lg px-3 py-2 text-left ${printer.method === v ? 'bg-accent text-espresso' : 'border border-line text-cream/70'}`}>
                  <b className="block">{l}</b><span className="text-[11px] opacity-75">{d}</span>
                </button>
              ))}
            </div>
            <p className="text-xs text-cream/50 mt-1.5">
              {printer.method === 'browser'
                ? 'Install the printer in Windows first (its driver, 58 or 80mm paper) and make it the default printer. Each print opens the print dialog; to print without the dialog, open Chrome from a shortcut with --kiosk-printing (see the setup notes).'
                : 'Android + Chrome only. Install RawBT from Google Play and pair the printer inside RawBT. RawBT only opens from a tap, so print from the Print buttons.'}
            </p>
          </div>
          <Toggle label="Print automatically when paid (“received” / counter charge)" on={printer.autoOnPaid} set={(v) => set({ autoOnPaid: v })} />
          {printer.method === 'rawbt'
            ? <Toggle label="Open the cash drawer on cash sales (drawer plugged into the printer)" on={printer.drawer} set={(v) => set({ drawer: v })} />
            : <p className="text-xs text-cream/50">Cash drawer: turn on “open drawer” in the printer's Windows driver settings.</p>}
          <div className="flex items-center justify-between gap-3">
            <span>Paper width</span>
            <div className="flex gap-1.5">
              {[58, 80].map((w) => (
                <button key={w} onClick={() => set({ width: w })}
                  className={`rounded-lg px-3 py-1.5 font-semibold ${printer.width === w ? 'bg-accent text-espresso' : 'border border-line text-cream/70'}`}>{w}mm</button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span>Copies per order</span>
            <div className="flex gap-1.5">
              {[1, 2].map((c) => (
                <button key={c} onClick={() => set({ copies: c })}
                  className={`rounded-lg px-3 py-1.5 font-semibold ${printer.copies === c ? 'bg-accent text-espresso' : 'border border-line text-cream/70'}`}>{c}</button>
              ))}
            </div>
          </div>
          <button onClick={() => printBytes(buildTestTicket(printer.width))}
            className="w-full rounded-lg border border-accent text-accent py-2.5 font-semibold">Print a test ticket</button>
        </div>
      )}
    </div>
  );
}

function Toggle({ label, on, set }) {
  return (
    <label className="flex items-center justify-between gap-3 cursor-pointer">
      <span>{label}</span>
      <button type="button" onClick={() => set(!on)} aria-pressed={on}
        className={`relative w-12 h-7 rounded-full transition ${on ? 'bg-emerald-500' : 'bg-line'}`}>
        <span className={`absolute top-1 w-5 h-5 rounded-full bg-cream transition-all ${on ? 'left-6' : 'left-1'}`} />
      </button>
    </label>
  );
}

function Column({ title, count, tone, children }) {
  return (
    <div className="rounded-2xl border border-line bg-roast/60 p-3 min-h-[40vh]">
      <div className={`text-xs font-semibold tracking-[0.15em] uppercase mb-3 ${tone}`}>{title} · {count}</div>
      <div className="space-y-2.5">{children}</div>
    </div>
  );
}

function OrderCard({ o, big, children }) {
  const age = minsAgo(o.created_at);
  return (
    <div className="rounded-xl border border-line bg-espresso p-3 fade-in">
      <div className="flex justify-between items-baseline">
        <div className="font-serif text-2xl font-extrabold text-accent">{queueLabel(o.queue_no)}</div>
        <div className={`text-xs ${age >= 10 ? 'text-red-300 font-semibold' : 'text-cream/45'}`}>{age} min</div>
      </div>
      <div className="font-semibold">{o.customer_name}
        {o.source === 'counter' && <span className="ml-2 align-middle rounded bg-cream/10 px-1.5 py-0.5 text-[10px] tracking-wider text-cream/70">WALK-IN · {o.payment_method === 'cash' ? 'CASH' : o.payment_method === 'qrph' ? 'QR' : 'CREDIT'}</span>}
      </div>
      <ul className={`mt-2 space-y-1 ${big ? 'text-base' : 'text-sm'}`}>
        {o.items.map((it, i) => (
          <li key={i}>
            <b>{it.qty}×</b> <span className="font-serif font-bold uppercase">{it.name}</span>
            <span className="text-cream/60"> · {it.temp === 'hot' ? 'HOT' : 'ICED'}{it.sweetness !== 'Regular' ? ` · ${it.sweetness}` : ''}</span>
          </li>
        ))}
      </ul>
      {o.notes && <div className="text-sm text-gold mt-1">“{o.notes}”</div>}
      <div className="text-xs text-cream/45 mt-1.5">
        {peso(o.total)}{o.discount_label ? ` · ${o.discount_label}` : ''}{o.credit_applied ? ` · ${peso(o.credit_applied)} studio credit` : ''}
        {o.payment_status === 'not_needed' ? ' · covered by credit' : ''}
      </div>
      <div className="mt-2.5">{children}</div>
    </div>
  );
}

function Btn({ ghost, ...p }) {
  return <button {...p} className={`flex-1 w-full rounded-lg py-2.5 text-sm font-semibold ${ghost ? 'border border-line text-cream/60 !w-auto px-3 flex-none' : 'bg-accent text-espresso'}`} />;
}

function PendingPayment({ p, onDone }) {
  const table = p.kind === 'booking' ? 'mbc_bookings' : 'mbc_members';
  async function confirmPaid() {
    const now = new Date().toISOString();
    const patch = p.kind === 'booking'
      ? { payment_status: 'paid', status: 'confirmed', confirmed_at: now }
      : { payment_status: 'paid', status: 'active', activated_at: now };
    const { error } = await supabase.from(table).update(patch).eq('id', p.id);
    if (error) alert(error.message); else onDone();
  }
  async function cancel() {
    if (!confirm('Cancel this request?')) return;
    const { error } = await supabase.from(table).update({ status: 'cancelled' }).eq('id', p.id);
    if (error) alert(error.message); else onDone();
  }
  return (
    <div className="rounded-xl border border-line bg-espresso p-3 text-sm">
      <div className="flex justify-between">
        <b>{p.kind === 'booking' ? 'Studio booking' : p.tier?.name || 'Membership'}</b>
        <span className="text-accent font-bold">{peso(p.amount)}</span>
      </div>
      <div>{p.name} · {p.mobile}</div>
      {p.kind === 'booking' && <div className="text-cream/60">{fmtDate(p.start_at)} · {fmtTime(p.start_at)}–{fmtTime(p.end_at)}</div>}
      <div className={`text-xs mt-1 ${p.payment_status === 'claimed' ? 'text-gold' : 'text-cream/45'}`}>
        {p.payment_status === 'claimed' ? `Customer says paid${p.payment_ref ? ` · ref ${p.payment_ref}` : ''}` : 'Not paid yet'}
      </div>
      <div className="flex gap-2 mt-2">
        <Btn onClick={confirmPaid}>✓ Received</Btn>
        <Btn ghost onClick={cancel}>Cancel</Btn>
      </div>
    </div>
  );
}
