import { useParams } from 'react-router-dom';
import { usePoll } from '../lib/usePoll';
import PayPanel from '../components/PayPanel';
import { Spinner } from '../components/ui';
import { load, save } from '../lib/store';

export default function MemberStatus() {
  const { id } = useParams();
  const { data: m, error, refresh } = usePoll('mbc_get_member', { p_id: id }, (d) => d && d.status === 'pending_payment');

  if (m === undefined) return error ? <p className="p-6 text-center text-red-300">{error}</p> : <Spinner />;
  if (m === null) return <p className="p-6 text-center text-cream/60">Membership not found.</p>;

  if (m.code) {
    const me = load('mbc.me', {});
    if (me.memberCode !== m.code) save('mbc.me', { ...me, memberCode: m.code });
  }

  return (
    <section className="px-4 pt-5 fade-in">
      <div className="text-center mb-6">
        <div className="text-[11px] tracking-[0.25em] uppercase text-cream/55">{m.tier}</div>
        <div className="font-serif text-3xl font-bold mt-1">{m.name}</div>
      </div>

      {m.status === 'pending_payment' && (
        <PayPanel kind="member" id={m.id} amount={m.amount} paymentStatus={m.payment_status} onClaimed={refresh} />
      )}
      {m.status === 'active' && (
        <div className="rounded-2xl bg-gradient-to-br from-gold to-accent text-espresso p-6 text-center">
          <div className="text-[11px] tracking-[0.25em] uppercase font-semibold opacity-70">♛ Your member code</div>
          <div className="font-serif text-5xl font-extrabold tracking-widest mt-1">{m.code}</div>
          <p className="text-sm mt-2 font-medium">Enter it with your mobile number at checkout for {m.discount_pct}% off. We've saved it on this phone too.</p>
        </div>
      )}
      {m.status === 'cancelled' && (
        <div className="rounded-2xl border border-red-400/40 bg-red-500/10 p-4 text-center text-red-200">This membership request was cancelled. Please ask at the bar.</div>
      )}
    </section>
  );
}
