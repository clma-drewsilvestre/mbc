import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, rpc } from '../lib/supabase';
import { peso } from '../lib/format';
import { load, save, rememberRecent } from '../lib/store';
import { Field, Input, Button, ErrorNote, Spinner, Modal } from '../components/ui';

export default function Membership() {
  const nav = useNavigate();
  const [tiers, setTiers] = useState(null);
  const [joining, setJoining] = useState(null);
  const saved = load('mbc.me', {});
  const [f, setF] = useState({ name: saved.name || '', mobile: saved.mobile || '', email: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    supabase.from('mbc_membership_tiers').select('*').eq('active', true).order('sort').then(({ data }) => setTiers(data || []));
  }, []);

  async function join() {
    setErr('');
    if (!f.name.trim()) return setErr('Please enter your name.');
    if (f.mobile.replace(/\D/g, '').length < 10) return setErr('Please enter a valid mobile number — it’s how we verify your member code.');
    setBusy(true);
    try {
      const res = await rpc('mbc_join_membership', { p: { ...f, tier: joining.slug } });
      save('mbc.me', { ...load('mbc.me', {}), name: f.name, mobile: f.mobile });
      rememberRecent('member', res.id);
      nav(`/member/${res.id}`);
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }

  if (!tiers) return <Spinner />;

  return (
    <section className="px-4 pt-5 fade-in">
      <h1 className="font-serif text-3xl font-extrabold gold-text">Membership</h1>
      <p className="text-sm text-cream/60 mt-1">For the regulars building something here.</p>

      <div className="space-y-3 mt-5">
        {tiers.map((t) => (
          <div key={t.slug} className="rounded-2xl border border-accent/40 bg-gradient-to-br from-accent/15 to-roast p-5">
            <div className="flex justify-between items-start">
              <div>
                <div className="text-[10px] tracking-[0.25em] uppercase text-gold">♛ {t.discount_pct}% off every drink</div>
                <h2 className="font-serif text-2xl font-bold mt-1">{t.name}</h2>
              </div>
              <div className="font-serif text-2xl font-bold text-accent">{peso(t.price)}</div>
            </div>
            <ul className="mt-3 space-y-1.5 text-sm text-cream/80">
              {t.perks.map((p) => <li key={p} className="flex gap-2"><span className="text-accent">✦</span>{p}</li>)}
            </ul>
            <Button className="mt-4" onClick={() => setJoining(t)}>Become a {t.name}</Button>
          </div>
        ))}
        {!tiers.length && <p className="text-cream/55 text-sm">Membership sign-ups are closed for now. Ask at the bar.</p>}
      </div>

      <div className="rounded-2xl border border-line bg-roast p-4 mt-4 text-sm text-cream/70">
        <b className="text-cream">Booked the studio?</b> You're a House Guest — 5% off drinks during your booking with your booking code. No membership needed.
      </div>

      {joining && (
        <Modal onClose={() => setJoining(null)}>
          <h3 className="font-serif text-2xl font-bold">{joining.name} · {peso(joining.price)}</h3>
          <p className="text-sm text-cream/60 mb-4">Your member code appears as soon as our barista confirms your payment.</p>
          <Field label="Full name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></Field>
          <Field label="Mobile" hint="You'll enter this with your member code when ordering.">
            <Input value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} inputMode="tel" placeholder="09XX XXX XXXX" autoComplete="tel" />
          </Field>
          <Field label="Email (optional)"><Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} type="email" autoComplete="email" /></Field>
          <ErrorNote>{err}</ErrorNote>
          <Button onClick={join} disabled={busy}>{busy ? 'Saving…' : `Continue to payment · ${peso(joining.price)}`}</Button>
        </Modal>
      )}
    </section>
  );
}
