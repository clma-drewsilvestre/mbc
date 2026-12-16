export function Field({ label, hint, children }) {
  return (
    <label className="block mb-3">
      <span className="block text-[11px] tracking-[0.15em] uppercase text-cream/60 mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-xs text-cream/45 mt-1">{hint}</span>}
    </label>
  );
}

export const inputCls =
  'w-full bg-roast border border-line rounded-xl px-3.5 py-3 text-cream placeholder:text-cream/30 focus:outline-none focus:border-accent';

export function Input(props) {
  return <input {...props} className={inputCls + ' ' + (props.className || '')} />;
}

export function Button({ variant = 'primary', className = '', ...props }) {
  const base = 'w-full rounded-xl py-3.5 font-semibold text-sm tracking-wide transition disabled:opacity-40';
  const v = {
    primary: 'gold-fill font-bold active:brightness-90',
    ghost: 'border border-accent/50 text-accent',
    dark: 'bg-crema text-cream border border-line',
  }[variant];
  return <button {...props} className={`${base} ${v} ${className}`} />;
}

export function ErrorNote({ children }) {
  if (!children) return null;
  return <div className="rounded-xl border border-red-400/40 bg-red-500/10 text-red-200 text-sm px-4 py-3 my-3">{children}</div>;
}

export function Card({ className = '', children }) {
  return <div className={`rounded-2xl border border-line bg-roast p-4 ${className}`}>{children}</div>;
}

export function Row({ label, value, bold, tone }) {
  return (
    <div className={`flex justify-between py-1 ${bold ? 'font-semibold text-base' : 'text-sm'} ${tone || ''}`}>
      <span>{label}</span><span>{value}</span>
    </div>
  );
}

export function Modal({ onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="w-full max-w-lg bg-espresso border-t sm:border border-line rounded-t-3xl sm:rounded-3xl p-5 safe-bottom max-h-[92dvh] overflow-y-auto fade-in"
        onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

export function Spinner({ label = 'Loading…' }) {
  return <div className="py-16 text-center text-cream/50 text-sm pulse">{label}</div>;
}
