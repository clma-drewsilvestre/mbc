import { useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { usePoll } from '../lib/usePoll';
import { peso, queueLabel, fmtTime } from '../lib/format';
import PayPanel from '../components/PayPanel';
import { Card, Row, Spinner } from '../components/ui';
import { DrinkPhoto } from '../lib/photos';

const STEPS = [
  ['awaiting_payment', 'Payment'],
  ['making', 'Making'],
  ['ready', 'Ready'],
  ['completed', 'Picked up'],
];

export default function OrderStatus() {
  const { id } = useParams();
  const { data: o, error, refresh } = usePoll('mbc_get_order', { p_id: id }, (d) => d && !['completed', 'cancelled'].includes(d.status));
  const wasReady = useRef(false);

  useEffect(() => {
    if (o?.status === 'ready' && !wasReady.current) {
      wasReady.current = true;
      navigator.vibrate?.([200, 100, 200]);
    }
  }, [o?.status]);

  if (o === undefined) return error ? <p className="p-6 text-center text-red-300">{error}</p> : <Spinner />;
  if (o === null) return <p className="p-6 text-center text-cream/60">Order not found. <Link to="/" className="text-accent underline">Back to menu</Link></p>;

  const idx = STEPS.findIndex(([s]) => s === o.status);

  return (
    <section className="px-4 pt-5 fade-in">
      <div className="text-center">
        <div className="text-[11px] tracking-[0.25em] uppercase text-cream/55">Order for {o.customer_name}</div>
        <div className="font-serif text-6xl font-extrabold text-accent mt-1">{queueLabel(o.queue_no)}</div>
        <div className="text-xs text-cream/45 mt-1">Placed {fmtTime(o.created_at)}</div>
      </div>

      {o.status === 'cancelled' ? (
        <div className="mt-6 rounded-2xl border border-red-400/40 bg-red-500/10 p-4 text-center text-red-200">
          This order was cancelled. Please talk to our barista if this is unexpected.
        </div>
      ) : (
        <div className="flex items-center gap-1 mt-6">
          {STEPS.map(([s, label], i) => (
            <div key={s} className="flex-1 text-center">
              <div className={`h-1.5 rounded-full ${i <= idx ? 'bg-accent' : 'bg-line'} ${i === idx && o.status !== 'completed' ? 'pulse' : ''}`} />
              <div className={`text-[10px] tracking-wider uppercase mt-1.5 ${i <= idx ? 'text-accent' : 'text-cream/40'}`}>{label}</div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-6">
        {o.status === 'awaiting_payment' && (
          <PayPanel kind="order" id={o.id} amount={o.total} paymentStatus={o.payment_status} onClaimed={refresh} />
        )}
        {o.status === 'making' && (
          <Card className="text-center">
            <div className="font-serif text-2xl font-bold">We're making your drinks</div>
            <p className="text-sm text-cream/60 mt-1">Stay in the studio — this page will tell you when they're ready.</p>
          </Card>
        )}
        {o.status === 'ready' && (
          <div className="rounded-2xl bg-accent text-espresso p-5 text-center">
            <div className="font-serif text-3xl font-extrabold">Ready at the bar!</div>
            <p className="text-sm mt-1 font-medium">Show {queueLabel(o.queue_no)} to our barista to pick up.</p>
          </div>
        )}
        {o.status === 'completed' && (
          <Card className="text-center">
            <div className="font-serif text-2xl font-bold">Enjoy, {o.customer_name}.</div>
            <p className="text-sm text-cream/60 mt-1">Build your next level here.</p>
          </Card>
        )}
      </div>

      <Card className="mt-5">
        {o.items.map((it, i) => (
          <div key={i} className="flex items-center gap-3 text-sm py-1.5">
            <DrinkPhoto slug={it.slug} alt="" className="w-11 h-11 shrink-0" />
            <span className="flex-1">{it.qty}× <b className="font-serif uppercase">{it.name}</b> <span className="text-cream/50">· {it.temp} · {it.sweetness}</span></span>
            <span>{peso(it.line_total)}</span>
          </div>
        ))}
        <div className="h-px bg-line my-2" />
        <Row label="Subtotal" value={peso(o.subtotal)} />
        {o.discount_amount > 0 && <Row label={o.discount_label} value={'− ' + peso(o.discount_amount)} tone="text-emerald-300" />}
        {o.credit_applied > 0 && <Row label="Studio drink credit" value={'− ' + peso(o.credit_applied)} tone="text-emerald-300" />}
        <Row label={o.payment_status === 'paid' || o.payment_status === 'not_needed' ? 'Paid' : 'Total'} value={peso(o.total)} bold />
      </Card>

      <Link to="/" className="block text-center text-sm text-accent mt-5">Order another drink</Link>
    </section>
  );
}
