import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../lib/cart';
import { rpc } from '../lib/supabase';
import { peso } from '../lib/format';
import { load, save, rememberRecent } from '../lib/store';
import { Field, Input, Button, ErrorNote, Row, Card } from '../components/ui';
import { Stepper } from './Menu';
import { DrinkPhoto } from '../lib/photos';

export default function Checkout() {
  const cart = useCart();
  const nav = useNavigate();
  const saved = load('mbc.me', {});
  const [name, setName] = useState(saved.name || '');
  const [mobile, setMobile] = useState(saved.mobile || '');
  const [notes, setNotes] = useState('');
  const [bookingCode, setBookingCode] = useState(saved.bookingCode || '');
  const [memberCode, setMemberCode] = useState(saved.memberCode || '');
  const [booking, setBooking] = useState(null); // result of mbc_check_booking
  const [member, setMember] = useState(null);   // result of mbc_check_member
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  if (cart.count === 0) {
    return (
      <div className="px-5 py-16 text-center">
        <p className="text-cream/60">Your order is empty.</p>
        <Link to="/" className="inline-block mt-4 text-accent underline underline-offset-4">Back to the menu</Link>
      </div>
    );
  }

  // Preview only — the server recalculates everything when the order is placed.
  const pct = Math.max(member?.ok ? member.discount_pct : 0, booking?.ok ? booking.discount_pct : 0);
  const discount = Math.round((cart.subtotal * pct) / 100);
  const after = cart.subtotal - discount;
  const credit = booking?.ok ? Math.min(booking.credit_left, after) : 0;
  const total = after - credit;
  const discountLabel = pct === 0 ? null
    : member?.ok && member.discount_pct >= (booking?.ok ? booking.discount_pct : 0) ? `${member.tier} ${pct}%` : `Studio guest ${pct}%`;

  async function checkBooking() {
    setErr(''); setBooking(null);
    if (!bookingCode.trim()) return;
    try { setBooking(await rpc('mbc_check_booking', { p_code: bookingCode })); } catch (e) { setErr(e.message); }
  }
  async function checkMember() {
    setErr(''); setMember(null);
    if (!memberCode.trim()) return;
    try { setMember(await rpc('mbc_check_member', { p_code: memberCode, p_mobile: mobile })); } catch (e) { setErr(e.message); }
  }

  async function place() {
    setErr('');
    if (!name.trim()) return setErr('Please enter your name so we can call you.');
    if (memberCode.trim() && mobile.replace(/\D/g, '').length < 10) return setErr('Enter the mobile number on your Gold membership.');
    setBusy(true);
    try {
      const res = await rpc('mbc_place_order', {
        p: {
          name, mobile, notes,
          booking_code: booking?.ok ? bookingCode : '',
          member_code: member?.ok ? memberCode : '',
          items: cart.lines.map((l) => ({ slug: l.slug, temp: l.temp, sweetness: l.sweetness, qty: l.qty })),
        },
      });
      save('mbc.me', { name, mobile, bookingCode: booking?.ok ? bookingCode : '', memberCode: member?.ok ? memberCode : '' });
      rememberRecent('order', res.id);
      cart.clear();
      nav(`/order/${res.id}`, { replace: true });
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }

  return (
    <section className="px-4 pt-5 fade-in">
      <h1 className="font-serif text-3xl font-extrabold gold-text">Your order</h1>
      <p className="text-sm text-cream/55">Pick up at the bar when your number is called.</p>

      <Card className="mt-4">
        {cart.lines.map((l) => (
          <div key={l.key} className="flex items-center gap-3 py-2.5 border-b border-line last:border-0">
            <DrinkPhoto slug={l.slug} alt="" className="w-14 h-14 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold uppercase font-serif">{l.name}</div>
              <div className="text-xs text-cream/55">{l.temp === 'hot' ? 'Hot 12oz' : 'Iced 16oz'} · {l.sweetness} · {peso(l.price)}</div>
            </div>
            <Stepper qty={l.qty} setQty={(q) => cart.setQty(l.key, q)} min={0} />
          </div>
        ))}
        <Link to="/" className="block text-center text-sm text-accent mt-3">+ Add more drinks</Link>
      </Card>

      <div className="mt-5">
        <Field label="Your name (we'll call this out)">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Andrea" autoComplete="given-name" />
        </Field>
        <Field label="Mobile (optional, needed for Gold members)">
          <Input value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="09XX XXX XXXX" inputMode="tel" autoComplete="tel" />
        </Field>
        <Field label="Notes for the barista (optional)">
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. extra ice" maxLength={200} />
        </Field>
      </div>

      <Card className="mt-2">
        <div className="text-sm font-semibold text-cream">Discounts & studio credit</div>
        <p className="text-xs text-cream/55 mb-3">Booked the studio? Enter your booking code for 5% off plus your drink credit. Gold members get 10% off. The better discount applies.</p>
        <CodeRow label="Studio booking code" value={bookingCode} setValue={(v) => { setBookingCode(v); setBooking(null); }} onCheck={checkBooking} placeholder="S·····"
          result={booking && (booking.ok
            ? <span className="text-emerald-300">Welcome, {booking.name}! {peso(booking.credit_left)} drink credit left.</span>
            : <span className="text-red-300">That booking isn't active right now (it works from 15 min before your slot).</span>)} />
        <CodeRow label="Gold member code" value={memberCode} setValue={(v) => { setMemberCode(v); setMember(null); }} onCheck={checkMember} placeholder="G·····"
          result={member && (member.ok
            ? <span className="text-emerald-300">Hi {member.name}! {member.discount_pct}% off applied.</span>
            : <span className="text-red-300">Code and mobile number don't match an active membership.</span>)} />
      </Card>

      <Card className="mt-4">
        <Row label="Subtotal" value={peso(cart.subtotal)} />
        {discount > 0 && <Row label={discountLabel} value={'− ' + peso(discount)} tone="text-emerald-300" />}
        {credit > 0 && <Row label="Studio drink credit" value={'− ' + peso(credit)} tone="text-emerald-300" />}
        <div className="h-px bg-line my-2" />
        <Row label="To pay" value={peso(total)} bold />
      </Card>

      <ErrorNote>{err}</ErrorNote>
      <Button className="mt-4 mb-4" onClick={place} disabled={busy}>
        {busy ? 'Sending to the bar…' : total === 0 ? 'Send order to the bar' : `Place order · ${peso(total)}`}
      </Button>
      {total > 0 && <p className="text-center text-xs text-cream/45">You'll pay by QR Ph on the next screen.</p>}
    </section>
  );
}

function CodeRow({ label, value, setValue, onCheck, placeholder, result }) {
  return (
    <div className="mb-3">
      <span className="block text-[11px] tracking-[0.15em] uppercase text-cream/60 mb-1.5">{label}</span>
      <div className="flex gap-2">
        <Input value={value} onChange={(e) => setValue(e.target.value.toUpperCase())} placeholder={placeholder} className="uppercase tracking-widest" />
        <button onClick={onCheck} className="shrink-0 px-4 rounded-xl border border-accent/50 text-accent text-sm font-semibold">Apply</button>
      </div>
      {result && <div className="text-xs mt-1.5">{result}</div>}
    </div>
  );
}
