import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { load, save } from './store';

const CartCtx = createContext(null);

// A cart line is one drink with its options: { key, slug, name, subtitle, price, temp, sweetness, qty }
export function CartProvider({ children }) {
  const [lines, setLines] = useState(() => load('mbc.cart', []));
  useEffect(() => save('mbc.cart', lines), [lines]);

  const api = useMemo(() => {
    const count = lines.reduce((s, l) => s + l.qty, 0);
    const subtotal = lines.reduce((s, l) => s + l.qty * l.price, 0);
    return {
      lines, count, subtotal,
      add(item) {
        const key = `${item.slug}|${item.temp}|${item.sweetness}`;
        setLines((ls) => {
          const hit = ls.find((l) => l.key === key);
          if (hit) return ls.map((l) => (l.key === key ? { ...l, qty: Math.min(20, l.qty + item.qty) } : l));
          return [...ls, { ...item, key }];
        });
      },
      setQty(key, qty) {
        setLines((ls) => (qty <= 0 ? ls.filter((l) => l.key !== key) : ls.map((l) => (l.key === key ? { ...l, qty: Math.min(20, qty) } : l))));
      },
      // Keep cart prices in step with the live menu (drop items that were removed).
      sync(menu) {
        setLines((ls) => ls.flatMap((l) => {
          const m = menu.find((x) => x.slug === l.slug && x.active);
          return m ? [{ ...l, price: m.price, name: m.name, subtitle: m.subtitle }] : [];
        }));
      },
      clear() { setLines([]); },
    };
  }, [lines]);

  return <CartCtx.Provider value={api}>{children}</CartCtx.Provider>;
}

export const useCart = () => useContext(CartCtx);
