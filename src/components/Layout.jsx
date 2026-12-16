import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { useCart } from '../lib/cart';
import { peso } from '../lib/format';
import { ENROLL_URL } from '../lib/supabase';
import RecentStrip from './RecentStrip';

const tabs = [
  ['/', 'Order'],
  ['/studio', 'Book Studio'],
  ['/membership', 'Gold Member'],
];

export default function Layout() {
  const cart = useCart();
  const { pathname } = useLocation();
  const showCartBar = cart.count > 0 && pathname === '/';

  return (
    <div className="min-h-dvh pb-28 board-bg">
      <header className="px-5 pt-5 pb-2 text-center max-w-lg mx-auto">
        <Link to="/" className="inline-block">
          {/* logo cut from the printed board; "lighten" drops its black background */}
          <img src="/menu/logo.webp" alt="Mentors Business Café" width="560" height="147"
            className="h-12 w-auto mx-auto mix-blend-lighten" />
        </Link>
      </header>

      <nav className="sticky top-0 z-30 bg-espresso/95 backdrop-blur border-b border-line">
        <div className="max-w-lg mx-auto flex">
          {tabs.map(([to, label]) => (
            <NavLink key={to} to={to} end
              className={({ isActive }) =>
                'flex-1 text-center py-3 text-[11px] font-semibold tracking-[0.18em] uppercase border-b-2 ' +
                (isActive ? 'text-accent border-accent' : 'text-cream/55 border-transparent')}>
              {label}
            </NavLink>
          ))}
        </div>
      </nav>

      <RecentStrip />

      <main className="max-w-lg mx-auto">
        <Outlet />
      </main>

      <footer className="max-w-lg mx-auto px-5 py-8 text-center text-xs text-cream/45 space-y-2">
        <div className="rule mb-4" />
        <p>Looking for courses? <a href={ENROLL_URL} className="text-accent underline underline-offset-4">Enroll at Mentoris Institute →</a></p>
        <p>Mentors Business Café × CLMA</p>
      </footer>

      {showCartBar && (
        <div className="fixed bottom-0 inset-x-0 z-40 safe-bottom px-4 pt-3 bg-gradient-to-t from-espresso via-espresso/95 to-transparent">
          <Link to="/checkout"
            className="max-w-lg mx-auto flex items-center justify-between rounded-2xl gold-fill px-5 py-4 font-bold shadow-lg shadow-black/50">
            <span>{cart.count} {cart.count === 1 ? 'drink' : 'drinks'} · View order</span>
            <span>{peso(cart.subtotal)}</span>
          </Link>
        </div>
      )}
    </div>
  );
}
