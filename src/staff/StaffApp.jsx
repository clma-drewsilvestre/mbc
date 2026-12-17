import { useEffect, useState } from 'react';
import { NavLink, Routes, Route, Navigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Field, Input, Button, ErrorNote, Spinner } from '../components/ui';
import Bar from './Bar';
import Bookings from './Bookings';
import Members from './Members';
import MenuAdmin from './MenuAdmin';
import Settings from './Settings';
import Sales from './Sales';
import Counter from './Counter';
import Close from './Close';

export default function StaffApp() {
  const [session, setSession] = useState(undefined);
  const [isStaff, setIsStaff] = useState(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setIsStaff(null); return; }
    supabase.rpc('mbc_is_staff').then(({ data }) => setIsStaff(!!data));
  }, [session]);

  if (session === undefined) return <Spinner />;
  if (!session) return <Login />;
  if (isStaff === null) return <Spinner label="Checking access…" />;
  if (!isStaff) {
    return (
      <div className="max-w-sm mx-auto p-6 text-center">
        <p className="text-cream/70">{session.user.email} isn't set up as café staff yet. Ask the owner to add you.</p>
        <Button variant="ghost" className="mt-4" onClick={() => supabase.auth.signOut()}>Sign out</Button>
      </div>
    );
  }

  const links = [['', 'Bar'], ['counter', 'Counter'], ['bookings', 'Studio'], ['members', 'Members'], ['menu', 'Menu'], ['sales', 'Sales'], ['close', 'Close'], ['settings', 'Settings']];
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 bg-espresso border-b border-line">
        <div className="flex items-center gap-1 px-3 overflow-x-auto">
          <div className="flex items-center gap-2 font-serif font-extrabold text-accent pr-3 py-2 shrink-0"><img src="/icon-192.png" alt="" className="w-7 h-7 rounded-md" />Staff</div>
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end
              className={({ isActive }) => `shrink-0 px-3 py-3 text-xs font-semibold tracking-[0.15em] uppercase border-b-2 ${isActive ? 'text-accent border-accent' : 'text-cream/55 border-transparent'}`}>
              {label}
            </NavLink>
          ))}
          <button onClick={() => supabase.auth.signOut()} className="ml-auto shrink-0 text-xs text-cream/45 px-3">Sign out</button>
        </div>
      </header>
      <Routes>
        <Route index element={<Bar />} />
        <Route path="counter" element={<Counter />} />
        <Route path="bookings" element={<Bookings />} />
        <Route path="members" element={<Members />} />
        <Route path="menu" element={<MenuAdmin />} />
        <Route path="sales" element={<Sales />} />
        <Route path="close" element={<Close />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/staff" replace />} />
      </Routes>
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setErr(error.message);
    setBusy(false);
  }
  return (
    <form onSubmit={submit} className="max-w-sm mx-auto px-5 pt-16">
      <div className="text-center mb-8">
        <img src="/menu/logo.webp" alt="Mentors Business Café" width="560" height="147" className="h-14 w-auto mx-auto mix-blend-lighten" />
        <div className="text-xs tracking-[0.3em] text-cream/60">STAFF SIGN-IN</div>
      </div>
      <Field label="Email"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></Field>
      <Field label="Password"><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
      <ErrorNote>{err}</ErrorNote>
      <Button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
    </form>
  );
}
