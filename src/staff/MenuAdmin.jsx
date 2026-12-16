import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { peso } from '../lib/format';
import { Spinner } from '../components/ui';
import { TIERS } from '../lib/useMenu';

export default function MenuAdmin() {
  const [rows, setRows] = useState(null);
  const reload = () => supabase.from('mbc_menu_items').select('*').order('sort').then(({ data }) => setRows(data || []));
  useEffect(() => { reload(); }, []);

  async function patch(id, p) {
    const { error } = await supabase.from('mbc_menu_items').update({ ...p, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) alert(error.message); else reload();
  }
  if (!rows) return <Spinner />;

  return (
    <div className="p-4 max-w-2xl">
      <p className="text-sm text-cream/55 mb-4">Tap <b>Sold out</b> to hide a drink from remote ordering. Price changes apply to new orders right away.</p>
      {TIERS.map(([key, label]) => (
        <div key={key} className="mb-5">
          <h3 className="font-serif text-xl font-bold text-accent mb-2 uppercase">{label}</h3>
          {rows.filter((r) => r.tier === key).map((r) => (
            <div key={r.id} className="flex items-center gap-3 rounded-xl border border-line bg-roast p-3 mb-2">
              <div className="flex-1">
                <b className="font-serif uppercase">{r.name}</b> <span className="text-cream/55 text-sm">{r.subtitle}</span>
              </div>
              <PriceEdit value={r.price} onSave={(price) => patch(r.id, { price })} />
              <button onClick={() => patch(r.id, { active: !r.active })}
                className={`w-24 py-2 rounded-lg text-xs font-semibold ${r.active ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'}`}>
                {r.active ? 'Available' : 'Sold out'}
              </button>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function PriceEdit({ value, onSave }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const dirty = Number(v) !== value && Number(v) > 0;
  return (
    <div className="flex items-center gap-1">
      <span className="text-cream/50 text-sm">₱</span>
      <input value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))} inputMode="numeric"
        className="w-16 bg-espresso border border-line rounded-lg px-2 py-1.5 text-right" />
      {dirty && <button onClick={() => onSave(Number(v))} className="text-xs text-accent font-semibold px-1">Save</button>}
      {!dirty && <span className="sr-only">{peso(value)}</span>}
    </div>
  );
}
