import { useEffect, useState } from 'react';
import { useCart } from '../lib/cart';
import { useMenu, TIERS } from '../lib/useMenu';
import { peso } from '../lib/format';
import { Modal, Button, Spinner, ErrorNote } from '../components/ui';

export default function Menu() {
  const { menu, settings, error } = useMenu();
  const cart = useCart();
  const [picked, setPicked] = useState(null);

  useEffect(() => { if (menu?.length) cart.sync(menu); }, [menu]); // eslint-disable-line

  if (!menu) return <Spinner label="Brewing the menu…" />;

  return (
    <section className="px-4 pt-5 fade-in">
      <div className="text-center">
        <h1 className="font-serif text-[2.1rem] leading-none font-extrabold text-cream">THE SIGNATURE TEN</h1>
        <p className="font-serif text-cream/80 mt-2">Ten cups, named for the climb — from Apprentice to CEO</p>
        <p className="text-[10px] tracking-[0.22em] text-cream/55 mt-3">HOT 12 OZ • ICED 16 OZ • ONE PRICE, EITHER WAY</p>
      </div>

      <ErrorNote>{error}</ErrorNote>
      {settings && !settings.ordering_open && (
        <ErrorNote>Remote ordering is paused right now. Please order at the bar.</ErrorNote>
      )}

      <div className="grid grid-cols-2 gap-2 mt-5 text-center">
        <div className="rounded-xl border border-line bg-roast py-2.5">
          <div className="text-[10px] tracking-[0.2em] text-cream/55">STUDIO GUEST</div>
          <div className="font-bold text-cream">{settings?.house_guest_pct ?? 5}% off</div>
        </div>
        <div className="rounded-xl bg-rose text-espresso py-2.5">
          <div className="text-[10px] tracking-[0.2em] opacity-75">GOLD MEMBER</div>
          <div className="font-bold">10% off</div>
        </div>
      </div>

      {TIERS.map(([key, label, tag]) => {
        const items = menu.filter((m) => m.tier === key);
        if (!items.length) return null;
        return (
          <div key={key} className="mt-7">
            <div className="flex items-baseline gap-3 mb-3">
              <h2 className="font-serif text-2xl font-bold text-rose uppercase">{label}</h2>
              <span className="font-serif italic text-sm text-cream/60">{tag}</span>
              <div className="flex-1 h-px bg-line" />
            </div>
            <div className="space-y-2.5">
              {items.map((m) => (
                <button key={m.slug} disabled={!m.active || (settings && !settings.ordering_open)}
                  onClick={() => setPicked(m)}
                  className="w-full text-left rounded-2xl border border-line bg-roast p-4 active:bg-crema disabled:opacity-45">
                  <div className="flex justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-serif text-xl font-bold text-cream uppercase">{m.name}</h3>
                        {m.badge && <span className="text-[10px] font-semibold tracking-wider uppercase rounded-full bg-gold/15 text-gold px-2 py-0.5">{m.badge}</span>}
                      </div>
                      <div className="font-serif text-cream/85">{m.subtitle}</div>
                      <p className="text-[13px] text-cream/60 mt-1 leading-snug">{m.description}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-serif text-xl font-bold text-rose">{peso(m.price)}</div>
                      <div className="mt-2 text-xs font-semibold text-espresso bg-rose rounded-full px-3 py-1 inline-block">
                        {m.active ? 'Add' : 'Sold out'}
                      </div>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        );
      })}

      <p className="text-center text-xs text-cream/45 mt-6">Order from the studio — pick up at the bar when your number is called.</p>

      {picked && <DrinkSheet drink={picked} onClose={() => setPicked(null)} onAdd={(item) => { cart.add(item); setPicked(null); }} />}
    </section>
  );
}

function DrinkSheet({ drink, onClose, onAdd }) {
  const [temp, setTemp] = useState(drink.iced_only ? 'iced' : 'iced');
  const [sweetness, setSweetness] = useState('Regular');
  const [qty, setQty] = useState(1);

  return (
    <Modal onClose={onClose}>
      <div className="flex justify-between items-start">
        <div>
          <h3 className="font-serif text-3xl font-bold uppercase">{drink.name}</h3>
          <div className="font-serif text-cream/80">{drink.subtitle}</div>
        </div>
        <button onClick={onClose} className="text-cream/50 text-2xl leading-none px-2" aria-label="Close">×</button>
      </div>
      <p className="text-sm text-cream/60 mt-2">{drink.description}</p>

      <Seg label="Serve it" value={temp} setValue={setTemp}
        options={[['iced', 'Iced · 16 oz'], ['hot', 'Hot · 12 oz', drink.iced_only]]}
        note={drink.iced_only ? 'Strategist is served iced only.' : null} />
      <Seg label="Sweetness" value={sweetness} setValue={setSweetness}
        options={[['Regular', 'Regular'], ['Less sweet', 'Less sweet'], ['No sugar', 'No sugar']]} />

      <div className="flex items-center justify-between mt-5">
        <span className="text-[11px] tracking-[0.15em] uppercase text-cream/60">Quantity</span>
        <Stepper qty={qty} setQty={setQty} />
      </div>

      <Button className="mt-6" onClick={() => onAdd({ slug: drink.slug, name: drink.name, subtitle: drink.subtitle, price: drink.price, temp, sweetness, qty })}>
        Add {qty} · {peso(drink.price * qty)}
      </Button>
    </Modal>
  );
}

function Seg({ label, value, setValue, options, note }) {
  return (
    <div className="mt-5">
      <div className="text-[11px] tracking-[0.15em] uppercase text-cream/60 mb-1.5">{label}</div>
      <div className="flex gap-2">
        {options.map(([v, l, disabled]) => (
          <button key={v} disabled={disabled} onClick={() => setValue(v)}
            className={`flex-1 rounded-xl py-2.5 text-sm font-semibold border disabled:opacity-30 ${value === v ? 'bg-rose text-espresso border-rose' : 'border-line text-cream/80'}`}>
            {l}
          </button>
        ))}
      </div>
      {note && <p className="text-xs text-cream/45 mt-1">{note}</p>}
    </div>
  );
}

export function Stepper({ qty, setQty, min = 1 }) {
  return (
    <div className="flex items-center rounded-xl border border-line">
      <button className="w-11 h-10 text-xl text-cream/80" onClick={() => setQty(Math.max(min, qty - 1))} aria-label="Less">−</button>
      <span className="w-8 text-center font-semibold">{qty}</span>
      <button className="w-11 h-10 text-xl text-cream/80" onClick={() => setQty(Math.min(20, qty + 1))} aria-label="More">+</button>
    </div>
  );
}
