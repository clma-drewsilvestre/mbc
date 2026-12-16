import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { peso, fmtDate } from '../lib/format';
import { useLive } from './useLive';
import { Spinner, Input } from '../components/ui';
import { SmallBtn } from './Bookings';

export default function Members() {
  const [q, setQ] = useState('');
  const { rows, reload } = useLive(['mbc_members'], () =>
    supabase.from('mbc_members').select('*, tier:mbc_membership_tiers(name)').order('created_at', { ascending: false }).limit(500));

  async function set(id, patch) {
    const { error } = await supabase.from('mbc_members').update(patch).eq('id', id);
    if (error) alert(error.message); else reload();
  }
  if (!rows) return <Spinner />;
  const needle = q.trim().toLowerCase();
  const list = rows.filter((m) => !needle || [m.name, m.mobile, m.code, m.email].some((v) => (v || '').toLowerCase().includes(needle)));

  return (
    <div className="p-4 max-w-3xl">
      <div className="flex gap-3 items-center mb-4">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, mobile or code" />
        <div className="text-sm text-cream/55 shrink-0">{rows.filter((m) => m.status === 'active').length} active</div>
      </div>
      <div className="space-y-2">
        {list.map((m) => (
          <div key={m.id} className="rounded-xl border border-line bg-roast p-3 text-sm flex flex-wrap justify-between gap-2">
            <div>
              <b>{m.name}</b> · {m.tier?.name} · <span className="tracking-widest">{m.code}</span>
              <div className="text-cream/60">{m.mobile}{m.email ? ` · ${m.email}` : ''} · joined {fmtDate(m.created_at)} · {peso(m.amount)}</div>
            </div>
            <div className="flex gap-2 items-center">
              <span className={`text-xs uppercase font-semibold ${m.status === 'active' ? 'text-emerald-300' : m.status === 'cancelled' ? 'text-red-300' : 'text-gold'}`}>{m.status.replace('_', ' ')}</span>
              {m.status === 'pending_payment' && <SmallBtn onClick={() => set(m.id, { status: 'active', payment_status: 'paid', activated_at: new Date().toISOString() })}>Mark paid</SmallBtn>}
              {m.status === 'active' && <SmallBtn ghost onClick={() => confirm(`Deactivate ${m.name}?`) && set(m.id, { status: 'cancelled' })}>Deactivate</SmallBtn>}
            </div>
          </div>
        ))}
        {!list.length && <p className="text-cream/50">No members found.</p>}
      </div>
    </div>
  );
}
