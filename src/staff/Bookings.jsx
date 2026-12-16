import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { peso, fmtDate, fmtTime } from '../lib/format';
import { useLive, manilaMidnightISO } from './useLive';
import { Spinner } from '../components/ui';

const STATUS_TONE = { pending_payment: 'text-gold', confirmed: 'text-emerald-300', cancelled: 'text-red-300', completed: 'text-cream/45' };

export default function Bookings() {
  const [showPast, setShowPast] = useState(false);
  const { rows, reload } = useLive(['mbc_bookings'], () => {
    let q = supabase.from('mbc_bookings').select('*').order('start_at', { ascending: !showPast }).limit(200);
    q = showPast ? q.lt('start_at', manilaMidnightISO()) : q.gte('start_at', manilaMidnightISO());
    return q;
  });

  useEffect(() => { reload(); }, [showPast]); // eslint-disable-line

  async function set(id, patch) {
    const { error } = await supabase.from('mbc_bookings').update(patch).eq('id', id);
    if (error) alert(error.message); else reload();
  }

  if (!rows) return <Spinner />;
  const byDay = {};
  rows.forEach((b) => { const d = fmtDate(b.start_at); (byDay[d] = byDay[d] || []).push(b); });

  return (
    <div className="p-4 max-w-3xl">
      <div className="flex gap-2 mb-4">
        {[[false, 'Upcoming'], [true, 'Past']].map(([v, l]) => (
          <button key={l} onClick={() => setShowPast(v)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold ${showPast === v ? 'bg-accent text-espresso' : 'border border-line text-cream/70'}`}>{l}</button>
        ))}
      </div>
      {!rows.length && <p className="text-cream/50">No bookings.</p>}
      {Object.entries(byDay).map(([day, list]) => (
        <div key={day} className="mb-5">
          <h3 className="font-serif text-xl font-bold text-accent mb-2">{day}</h3>
          <div className="space-y-2">
            {list.map((b) => (
              <div key={b.id} className="rounded-xl border border-line bg-roast p-3 text-sm">
                <div className="flex justify-between flex-wrap gap-2">
                  <b>{fmtTime(b.start_at)} – {fmtTime(b.end_at)} · {b.name}</b>
                  <span className={`uppercase text-xs font-semibold tracking-wider ${STATUS_TONE[b.status]}`}>{b.status.replace('_', ' ')}</span>
                </div>
                <div className="text-cream/65">{b.mobile}{b.email ? ` · ${b.email}` : ''}{b.guests ? ` · ${b.guests} guests` : ''} · code <b className="tracking-widest">{b.code}</b></div>
                {b.purpose && <div className="text-cream/55">“{b.purpose}”</div>}
                <div className="text-cream/65">{peso(b.amount)} · payment {b.payment_status}{b.payment_ref ? ` (ref ${b.payment_ref})` : ''} · drink credit used {peso(b.credit_used)} / {peso(b.credit)}</div>
                <div className="flex gap-2 mt-2">
                  {b.status === 'pending_payment' && <SmallBtn onClick={() => set(b.id, { status: 'confirmed', payment_status: 'paid', confirmed_at: new Date().toISOString() })}>Mark paid</SmallBtn>}
                  {b.status === 'confirmed' && <SmallBtn onClick={() => set(b.id, { status: 'completed' })}>Mark completed</SmallBtn>}
                  {['pending_payment', 'confirmed'].includes(b.status) && <SmallBtn ghost onClick={() => confirm('Cancel this booking and free the slot?') && set(b.id, { status: 'cancelled' })}>Cancel</SmallBtn>}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function SmallBtn({ ghost, ...p }) {
  return <button {...p} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${ghost ? 'border border-line text-cream/60' : 'bg-accent text-espresso'}`} />;
}
