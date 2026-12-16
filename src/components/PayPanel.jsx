import { useState } from 'react';
import { rpc } from '../lib/supabase';
import { peso } from '../lib/format';
import { Button, Input, ErrorNote } from './ui';

// QR Ph payment (PayMongo, Mentoris Institute). The barista confirms each payment
// against the Bukupay soundbox, so the customer only flags "I've paid".
export default function PayPanel({ kind, id, amount, paymentStatus, onClaimed }) {
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function claim() {
    setBusy(true); setErr('');
    try { await rpc('mbc_claim_payment', { p_kind: kind, p_id: id, p_ref: ref }); onClaimed?.(); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }

  if (paymentStatus === 'claimed') {
    return (
      <div className="rounded-2xl border border-gold/40 bg-gold/10 p-4 text-center">
        <div className="text-gold font-semibold pulse">Checking your payment…</div>
        <p className="text-sm text-cream/70 mt-1">Our barista is confirming {peso(amount)} on the payment box. This page updates by itself.</p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-line bg-roast p-4">
      <div className="text-center">
        <div className="text-[11px] tracking-[0.2em] uppercase text-cream/60">Amount to pay</div>
        <div className="font-serif text-4xl font-bold text-accent mt-1">{peso(amount)}</div>
        <p className="text-xs text-cream/55 mt-1">Enter this exact amount in your app.</p>
      </div>

      <img src="/qrph.jpg" alt="QR Ph code for Mentoris Institute" className="w-full max-w-[280px] mx-auto rounded-xl mt-4 bg-white" />

      <ol className="text-sm text-cream/75 mt-4 space-y-1.5 list-decimal pl-5">
        <li>Tap <b className="text-cream">Save QR</b> below (or screenshot it).</li>
        <li>Open GCash, Maya or your bank app → <b className="text-cream">Pay QR</b> → <b className="text-cream">Upload from gallery</b>.</li>
        <li>Pay <b className="text-accent">{peso(amount)}</b>, then come back and tap <b className="text-cream">I've paid</b>.</li>
      </ol>

      <a href="/qrph.jpg" download="MBC-QRPh.jpg" className="block text-center mt-4 rounded-xl border border-accent/50 text-accent py-3 text-sm font-semibold">
        Save QR
      </a>

      <div className="mt-4">
        <span className="block text-[11px] tracking-[0.15em] uppercase text-cream/60 mb-1.5">Reference no. (optional)</span>
        <Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Last 4–6 digits from your receipt" inputMode="numeric" />
      </div>
      <ErrorNote>{err}</ErrorNote>
      <Button className="mt-3" onClick={claim} disabled={busy}>{busy ? 'Sending…' : "I've paid"}</Button>
    </div>
  );
}
