import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { peso, manilaToday, addDays } from '../lib/format';
import { Spinner, Input } from '../components/ui';

export default function Sales() {
  const [from, setFrom] = useState(manilaToday());
  const [to, setTo] = useState(manilaToday());
  const [data, setData] = useState(null);

  useEffect(() => {
    setData(null);
    const a = new Date(from + 'T00:00:00+08:00').toISOString();
    const b = new Date(addDays(to, 1) + 'T00:00:00+08:00').toISOString();
    Promise.all([
      supabase.from('mbc_orders').select('*').gte('created_at', a).lt('created_at', b).order('created_at'),
      supabase.from('mbc_bookings').select('*').eq('payment_status', 'paid').gte('confirmed_at', a).lt('confirmed_at', b),
      supabase.from('mbc_members').select('*, tier:mbc_membership_tiers(name)').eq('payment_status', 'paid').gte('activated_at', a).lt('activated_at', b),
    ]).then(([o, bk, m]) => setData({ orders: o.data || [], bookings: bk.data || [], members: m.data || [] }));
  }, [from, to]);

  if (!data) return <Spinner />;
  const paidOrders = data.orders.filter((o) => o.payment_status === 'paid');
  const drinkCash = paidOrders.reduce((s, o) => s + o.total, 0);
  const byMethod = (m) => paidOrders.filter((o) => (o.payment_method || 'qrph') === m).reduce((s, o) => s + o.total, 0);
  const cashDrinks = byMethod('cash');
  const qrDrinks = drinkCash - cashDrinks;
  const counterCount = data.orders.filter((o) => o.source === 'counter' && o.status !== 'cancelled').length;
  const credit = data.orders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.credit_applied, 0);
  const studio = data.bookings.reduce((s, b) => s + b.amount, 0);
  const members = data.members.reduce((s, m) => s + m.amount, 0);
  const cups = {};
  data.orders.filter((o) => o.status !== 'cancelled').forEach((o) => o.items.forEach((it) => { cups[it.name] = (cups[it.name] || 0) + it.qty; }));

  function exportCSV() {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['type', 'date', 'ref', 'name', 'mobile', 'detail', 'amount_paid', 'method', 'credit_used', 'discount', 'payment_ref', 'status']];
    data.orders.forEach((o) => rows.push([o.source === 'counter' ? 'drinks-walkin' : 'drinks', o.created_at, '#' + o.queue_no, o.customer_name, o.mobile, o.items.map((i) => `${i.qty}x ${i.name} ${i.temp}`).join('; '), o.payment_status === 'paid' ? o.total : 0, o.payment_method || '', o.credit_applied, o.discount_amount, o.payment_ref, o.status]));
    data.bookings.forEach((b) => rows.push(['studio', b.confirmed_at, b.code, b.name, b.mobile, `${b.hours}h from ${b.start_at}`, b.amount, 'qrph', '', '', b.payment_ref, b.status]));
    data.members.forEach((m) => rows.push(['membership', m.activated_at, m.code, m.name, m.mobile, m.tier?.name, m.amount, 'qrph', '', '', m.payment_ref, m.status]));
    const blob = new Blob([rows.map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `mbc-sales-${from}-to-${to}.csv`; a.click();
  }

  return (
    <div className="p-4 max-w-3xl">
      <div className="flex gap-2 items-end mb-4 flex-wrap">
        <label className="text-xs text-cream/60">From<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="text-xs text-cream/60">To<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <button onClick={exportCSV} className="ml-auto px-4 py-3 rounded-xl border border-accent/50 text-accent text-sm font-semibold">Export CSV</button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <Stat label="Drink sales" value={peso(drinkCash)} />
        <Stat label="Studio bookings" value={peso(studio)} />
        <Stat label="Memberships" value={peso(members)} />
        <Stat label="Total received" value={peso(drinkCash + studio + members)} gold />
      </div>
      <div className="grid grid-cols-2 gap-2 mt-2">
        <Stat label="Cash in drawer (drinks)" value={peso(cashDrinks)} />
        <Stat label="QR Ph (drinks + studio + members)" value={peso(qrDrinks + studio + members)} />
      </div>
      <p className="text-xs text-cream/50 mt-2">Walk-in orders: {counterCount} · Studio drink credit redeemed: {peso(credit)} · Orders: {data.orders.length} ({data.orders.filter((o) => o.status === 'cancelled').length} cancelled)</p>
      <h3 className="font-serif text-xl font-bold text-accent mt-6 mb-2">Cups sold</h3>
      <div className="grid grid-cols-2 gap-1 text-sm">
        {Object.entries(cups).sort((a, b) => b[1] - a[1]).map(([n, c]) => (
          <div key={n} className="flex justify-between border-b border-line py-1"><span className="font-serif uppercase">{n}</span><b>{c}</b></div>
        ))}
        {!Object.keys(cups).length && <p className="text-cream/50">No drinks in this range.</p>}
      </div>
    </div>
  );
}

function Stat({ label, value, gold }) {
  return (
    <div className={`rounded-xl p-3 ${gold ? 'bg-accent text-espresso' : 'border border-line bg-roast'}`}>
      <div className="text-[10px] uppercase tracking-[0.15em] opacity-70">{label}</div>
      <div className="font-serif text-2xl font-bold">{value}</div>
    </div>
  );
}
