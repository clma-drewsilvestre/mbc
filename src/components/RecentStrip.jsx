import { Link, useLocation } from 'react-router-dom';
import { load } from '../lib/store';

// Shows a "Track your order" link if this phone placed something in the last 6 hours.
export default function RecentStrip() {
  const { pathname } = useLocation();
  const recent = load('mbc.recent', []).filter((r) => Date.now() - r.at < 6 * 3600 * 1000);
  const last = recent[0];
  if (!last) return null;
  const to = `/${last.kind}/${last.id}`;
  if (pathname === to) return null;
  const label = last.kind === 'order' ? 'Track your drink order' : last.kind === 'booking' ? 'View your studio booking' : 'View your membership';
  return (
    <div className="max-w-lg mx-auto px-4 pt-3">
      <Link to={to} className="block rounded-xl border border-accent/40 bg-accent/10 px-4 py-2.5 text-sm text-accent">
        {label} →
      </Link>
    </div>
  );
}
