import { useParams, Link } from 'react-router-dom';
import { usePoll } from '../lib/usePoll';
import { peso, fmtDate, fmtTime } from '../lib/format';
import PayPanel from '../components/PayPanel';
import { Card, Row, Spinner } from '../components/ui';

export default function BookingStatus() {
  const { id } = useParams();
  const { data: b, error, refresh } = usePoll('mbc_get_booking', { p_id: id }, (d) => d && d.status === 'pending_payment');

  if (b === undefined) return error ? <p className="p-6 text-center text-red-300">{error}</p> : <Spinner />;
  if (b === null) return <p className="p-6 text-center text-cream/60">Booking not found.</p>;

  return (
    <section className="px-4 pt-5 fade-in">
      <div className="text-center">
        <div className="text-[11px] tracking-[0.25em] uppercase text-cream/55">Studio booking</div>
        <div className="font-serif text-3xl font-bold mt-1">{fmtDate(b.start_at)}</div>
        <div className="text-cream/75">{fmtTime(b.start_at)} – {fmtTime(b.end_at)} · {b.hours} hours</div>
      </div>

      <div className="mt-6">
        {b.status === 'pending_payment' && (
          <>
            <p className="text-sm text-cream/60 text-center mb-3">Pay within 30 minutes to keep this slot.</p>
            <PayPanel kind="booking" id={b.id} amount={b.amount} paymentStatus={b.payment_status} onClaimed={refresh} />
          </>
        )}
        {(b.status === 'confirmed' || b.status === 'completed') && (
          <div className="rounded-2xl bg-accent text-espresso p-5 text-center">
            <div className="text-[11px] tracking-[0.25em] uppercase font-semibold opacity-70">Confirmed · your booking code</div>
            <div className="font-serif text-5xl font-extrabold tracking-widest mt-1">{b.code}</div>
            <p className="text-sm mt-2 font-medium">
              When you order drinks from the studio, enter this code for 5% off and your {peso(b.credit)} drink credit.
              Screenshot this page.
            </p>
          </div>
        )}
        {b.status === 'cancelled' && (
          <div className="rounded-2xl border border-red-400/40 bg-red-500/10 p-4 text-center text-red-200">
            This booking was cancelled{b.payment_status === 'unpaid' ? ' because payment wasn’t received within 30 minutes' : ''}.
            <Link to="/studio" className="block underline mt-2">Book another slot</Link>
          </div>
        )}
      </div>

      <Card className="mt-5">
        <Row label="Booked by" value={b.name} />
        <Row label={`${b.hours} hours × ${peso(b.rate)}`} value={peso(b.amount)} />
        <Row label="Drink credit" value={`${peso(b.credit - b.credit_used)} of ${peso(b.credit)} left`} tone="text-emerald-300" />
        <Row label="Payment" value={b.payment_status === 'paid' ? 'Received' : b.payment_status === 'claimed' ? 'Being checked' : 'Not yet paid'} />
      </Card>
    </section>
  );
}
