import { useEffect, useRef, useState } from 'react';
import { useCart } from '../lib/cart';
import { useMenu, TIERS } from '../lib/useMenu';
import { peso } from '../lib/format';
import { DrinkPhoto, BADGE_IMAGES } from '../lib/photos';
import { Modal, Button, Spinner, ErrorNote } from '../components/ui';

// Drinks shown in the "House favorites" strip (by badge on the menu).
const FEATURED = ['founder', 'operator', 'ceo'];

export default function Menu() {
  const { menu, settings, goldPct, error } = useMenu();
  const cart = useCart();
  const [picked, setPicked] = useState(null);
  const [showBoard, setShowBoard] = useState(false);
  const [activeTier, setActiveTier] = useState('entry');
  const [justAdded, setJustAdded] = useState(null);
  const sectionRefs = useRef({});

  useEffect(() => { if (menu?.length) cart.sync(menu); }, [menu]); // eslint-disable-line

  // Highlight the tier chip for the section currently on screen.
  useEffect(() => {
    if (!menu) return;
    const io = new IntersectionObserver((entries) => {
      const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) setActiveTier(vis.target.dataset.tier);
    }, { rootMargin: '-120px 0px -55% 0px' });
    Object.values(sectionRefs.current).forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [menu]);

  if (!menu) return <Spinner label="Brewing the menu…" />;

  const closed = settings && !settings.ordering_open;
  const featured = FEATURED.map((s) => menu.find((m) => m.slug === s)).filter(Boolean);
  const open = (m) => { if (m.active && !closed) setPicked(m); };
  const jump = (key) => sectionRefs.current[key]?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  function add(item) {
    cart.add(item);
    setPicked(null);
    setJustAdded(item.name);
    setTimeout(() => setJustAdded(null), 1800);
  }

  return (
    <section>
      {/* ---------- Hero ---------- */}
      <div className="px-5 pt-4 pb-2 text-center">
        <h1 className="font-serif text-[2.35rem] leading-[0.95] font-extrabold gold-text tracking-tight">THE SIGNATURE TEN</h1>
        <p className="font-serif text-cream/85 mt-2 text-[15px]">Ten cups, named for the climb — from Apprentice to CEO</p>
        <div className="flex items-center gap-3 mt-3">
          <div className="flex-1 h-px bg-gradient-to-r from-transparent to-accent/60" />
          <p className="text-[9.5px] font-semibold tracking-[0.22em] text-accent whitespace-nowrap">HOT 12 OZ • ICED 16 OZ • ONE PRICE</p>
          <div className="flex-1 h-px bg-gradient-to-l from-transparent to-accent/60" />
        </div>
      </div>

      <div className="px-4"><ErrorNote>{error}</ErrorNote></div>
      {closed && <div className="px-4"><ErrorNote>Remote ordering is paused right now. Please order at the bar.</ErrorNote></div>}

      {/* ---------- House favorites ---------- */}
      {featured.length > 0 && (
        <div className="mt-3">
          <div className="px-5 flex items-baseline justify-between">
            <h2 className="text-[11px] font-semibold tracking-[0.25em] text-accent uppercase">House favorites</h2>
            <button onClick={() => setShowBoard(true)} className="text-[11px] text-cream/55 underline underline-offset-4">See printed menu</button>
          </div>
          <div className="flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory px-4 pt-3 pb-2">
            {featured.map((m, i) => (
              <button key={m.slug} onClick={() => open(m)} disabled={!m.active || closed}
                style={{ animationDelay: `${i * 70}ms` }}
                className="rise snap-center shrink-0 w-[72%] max-w-[270px] text-left rounded-3xl gold-frame bg-gradient-to-b from-crema to-roast p-4 relative overflow-hidden disabled:opacity-50">
                <div className="absolute -top-10 -right-10 w-40 h-40 rounded-full bg-accent/10 blur-2xl" />
                <Badge badge={m.badge} className="absolute top-3 left-3" big />
                <DrinkPhoto slug={m.slug} alt={`${m.name} — ${m.subtitle}`} eager className="w-40 h-40 mx-auto" dim={!m.active} />
                <div className="mt-2 flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-serif text-2xl font-extrabold uppercase leading-none text-cream">{m.name}</div>
                    <div className="font-serif text-[13px] text-cream/70 mt-1 truncate">{m.subtitle}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-serif text-xl font-bold gold-text">{peso(m.price)}</div>
                  </div>
                </div>
                <div className="mt-3 rounded-full gold-fill text-center text-[13px] font-bold py-2">{m.active ? 'Order this' : 'Sold out'}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ---------- Tier chips (sticky) ---------- */}
      <div className="sticky top-[45px] z-20 mt-3 bg-espresso/92 backdrop-blur border-y border-line/70">
        <div className="flex gap-2 px-4 py-2.5 overflow-x-auto no-scrollbar">
          {TIERS.map(([key, label]) => (
            <button key={key} onClick={() => jump(key)}
              className={`shrink-0 rounded-full px-4 py-1.5 text-[11px] font-semibold tracking-[0.18em] uppercase transition ${activeTier === key ? 'gold-fill' : 'border border-line text-cream/65'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* ---------- Tier sections ---------- */}
      <div className="px-4">
        {TIERS.map(([key, label, tag]) => {
          const items = menu.filter((m) => m.tier === key);
          if (!items.length) return null;
          return (
            <div key={key} data-tier={key} ref={(el) => { sectionRefs.current[key] = el; }} className="pt-6 scroll-mt-28">
              <div className="flex items-baseline gap-3 mb-3">
                <h2 className="font-serif text-[1.7rem] font-extrabold gold-text uppercase leading-none">{label}</h2>
                <span className="font-serif italic text-[13px] text-cream/60">{tag}</span>
                <div className="flex-1 h-px bg-gradient-to-r from-accent/50 to-transparent" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                {items.map((m, i) => (
                  <DrinkTile key={m.slug} m={m} delay={i * 60} disabled={closed} onOpen={() => open(m)} />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* ---------- Discounts (like the bottom of the board) ---------- */}
      <div className="mt-8 grid grid-cols-2 rounded-2xl overflow-hidden gold-frame mx-4">
        <div className="bg-roast px-3 py-3.5 text-center">
          <div className="text-lg" aria-hidden="true">👥</div>
          <div className="text-[10px] font-semibold tracking-[0.2em] text-accent">STUDIO GUEST</div>
          <div className="font-extrabold text-cream text-lg leading-tight">{settings?.house_guest_pct ?? 5}% OFF</div>
        </div>
        <div className="gold-fill px-3 py-3.5 text-center">
          <div className="text-lg" aria-hidden="true">♛</div>
          <div className="text-[10px] font-semibold tracking-[0.2em] opacity-80">GOLD MEMBER</div>
          <div className="font-extrabold text-lg leading-tight">{goldPct ?? 10}% OFF</div>
        </div>
      </div>

      <p className="text-center text-xs text-cream/45 mt-5 px-6">Order from the studio — pick up at the bar when your number is called.</p>

      {justAdded && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-24 z-50 rounded-full gold-fill px-5 py-2.5 text-sm font-semibold shadow-lg shadow-black/50 fade-in">
          ✓ {justAdded} added
        </div>
      )}

      {picked && <DrinkSheet drink={picked} onClose={() => setPicked(null)} onAdd={add} />}
      {showBoard && (
        <Modal onClose={() => setShowBoard(false)}>
          <img src="/menu/menu-board.webp" alt="The Signature Ten printed menu board" className="w-full rounded-xl" />
          <Button variant="ghost" className="mt-4" onClick={() => setShowBoard(false)}>Close</Button>
        </Modal>
      )}
    </section>
  );
}

function DrinkTile({ m, delay, disabled, onOpen }) {
  const off = !m.active;
  return (
    <button onClick={onOpen} disabled={off || disabled} style={{ animationDelay: `${delay}ms` }}
      className="rise relative text-left rounded-2xl border border-line bg-gradient-to-b from-roast to-espresso p-3 pb-3.5 active:scale-[.98] transition disabled:cursor-not-allowed">
      <Badge badge={m.badge} className="absolute top-2 left-2 z-10" />
      <div className="relative">
        <div className="absolute inset-x-4 bottom-1 h-6 rounded-[50%] bg-accent/10 blur-md" />
        <DrinkPhoto slug={m.slug} alt={`${m.name} — ${m.subtitle}`} dim={off} className="relative w-full aspect-square" />
        {off && <span className="absolute inset-0 grid place-items-center"><span className="rounded-full bg-black/70 border border-line text-cream/80 text-[11px] font-semibold tracking-wider px-3 py-1">SOLD OUT</span></span>}
      </div>
      <div className="font-serif text-[1.15rem] font-extrabold uppercase leading-none mt-1.5 text-cream">{m.name}</div>
      <div className="font-serif text-[12.5px] text-cream/65 mt-1 leading-snug min-h-[2.1em] line-clamp-2">{m.subtitle}</div>
      <div className="flex items-center justify-between mt-2">
        <span className="font-serif text-lg font-bold gold-text">{peso(m.price)}</span>
        {!off && <span className="w-8 h-8 rounded-full gold-fill grid place-items-center text-lg font-bold leading-none" aria-hidden="true">+</span>}
      </div>
    </button>
  );
}

function Badge({ badge, className = '', big = false }) {
  if (!badge) return null;
  const img = BADGE_IMAGES[badge];
  if (img) return <img src={img} alt={badge} className={`${big ? 'h-14' : 'h-11'} w-auto drop-shadow ${className}`} />;
  return <span className={`rounded-full gold-fill text-[9.5px] font-bold tracking-wider uppercase px-2 py-0.5 ${className}`}>{badge}</span>;
}

function DrinkSheet({ drink, onClose, onAdd }) {
  const [temp, setTemp] = useState('iced');
  const [sweetness, setSweetness] = useState('Regular');
  const [qty, setQty] = useState(1);

  return (
    <Modal onClose={onClose}>
      <div className="relative -mx-5 -mt-5 px-5 pt-5 pb-2 rounded-t-3xl board-bg">
        <button onClick={onClose} className="absolute right-3 top-3 w-9 h-9 rounded-full bg-black/40 text-cream/80 text-2xl leading-none" aria-label="Close">×</button>
        <Badge badge={drink.badge} className="absolute left-4 top-4" big />
        <DrinkPhoto slug={drink.slug} alt={`${drink.name} — ${drink.subtitle}`} eager className="w-52 h-52 mx-auto rise" />
      </div>
      <div className="flex items-end justify-between gap-3 mt-2">
        <div>
          <h3 className="font-serif text-3xl font-extrabold uppercase gold-text leading-none">{drink.name}</h3>
          <div className="font-serif text-cream/85 mt-1">{drink.subtitle}</div>
        </div>
        <div className="font-serif text-2xl font-bold gold-text">{peso(drink.price)}</div>
      </div>
      <p className="text-sm text-cream/65 mt-2 leading-relaxed">{drink.description}</p>

      <Seg label="Serve it" value={temp} setValue={setTemp}
        options={[['iced', 'Iced · 16 oz'], ['hot', 'Hot · 12 oz', drink.iced_only]]}
        note={drink.iced_only ? `${drink.name} is served iced only.` : null} />
      <Seg label="Sweetness" value={sweetness} setValue={setSweetness}
        options={[['Regular', 'Regular'], ['Less sweet', 'Less sweet'], ['No sugar', 'No sugar']]} />

      <div className="flex items-center justify-between mt-5">
        <span className="text-[11px] tracking-[0.15em] uppercase text-cream/60">Quantity</span>
        <Stepper qty={qty} setQty={setQty} />
      </div>

      <button className="w-full mt-6 rounded-xl py-3.5 font-bold text-sm tracking-wide gold-fill"
        onClick={() => onAdd({ slug: drink.slug, name: drink.name, subtitle: drink.subtitle, price: drink.price, temp, sweetness, qty })}>
        Add {qty} · {peso(drink.price * qty)}
      </button>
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
            className={`flex-1 rounded-xl py-2.5 text-sm font-semibold border disabled:opacity-30 ${value === v ? 'gold-fill border-accent' : 'border-line text-cream/80'}`}>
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
