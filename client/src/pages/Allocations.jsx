import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useApi } from '../hooks';
import { dateTime, num } from '../format';
import { Empty, ErrorNote, Field, Loading, Panel, Status, Table } from '../components/ui';

// Allocations page: match a donation to a request (A6) and move each match
// through confirmed -> picked up -> delivered (A7), using Q4 to list a request's matches.
const NEXT = {
  pending: [['confirmed', 'Confirm'], ['cancelled', 'Cancel']],
  confirmed: [['picked_up', 'Mark picked up'], ['cancelled', 'Cancel']],
  picked_up: [['delivered', 'Mark delivered']],
  delivered: [],
  cancelled: [],
};

export default function Allocations() {
  const [params, setParams] = useSearchParams();
  const [form, setForm] = useState({
    donation_id: params.get('donation_id') || '',
    request_id: params.get('request_id') || '',
    quantity: '',
  });
  const [error, setError] = useState(null);
  const [created, setCreated] = useState(null);
  const [busy, setBusy] = useState(false);
  const trackId = params.get('request_id') || '';
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    setForm((f) => ({ ...f, donation_id: params.get('donation_id') || f.donation_id,
      request_id: params.get('request_id') || f.request_id }));
  }, [params]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(null); setCreated(null);
    try {
      const res = await api.post('/allocations', {
        donation_id: Number(form.donation_id), request_id: Number(form.request_id), quantity: Number(form.quantity),
      });
      setCreated(res);
      setParams({ request_id: String(form.request_id) });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>Allocations</h1>
        <p>Match donated food to a request, then record the pickup and the delivery.</p>
      </header>
      <div className="grid-main-side">
        <Panel title="Deliveries for a request"
               intro="Move each match along as the food is confirmed, picked up and delivered.">
          {trackId ? <MatchList requestId={trackId} key={`${trackId}-${created?.data?.allocation_id || ''}`} />
            : <Empty>Make a match, or open this page from a request, to see its deliveries here.</Empty>}
        </Panel>

        <Panel title="Match food to a request"
               intro="The server checks the category, both deadlines and the servings left before saving.">
          <form className="form" onSubmit={submit}>
            <Field label="Donation #" hint={<Link to="/donations">Browse donations ready for pickup</Link>} htmlFor="al-don">
              <input id="al-don" type="number" min="1" required value={form.donation_id} onChange={set('donation_id')} />
            </Field>
            <Field label="Request #" hint={<Link to="/requests">Find or post a request</Link>} htmlFor="al-req">
              <input id="al-req" type="number" min="1" required value={form.request_id} onChange={set('request_id')} />
            </Field>
            <Field label="Servings" htmlFor="al-qty">
              <input id="al-qty" type="number" min="1" required value={form.quantity} onChange={set('quantity')} />
            </Field>
            <button className="btn" type="submit" disabled={busy}>{busy ? 'Matching…' : 'Match food'}</button>
          </form>
          <ErrorNote error={error} />
          {created && (
            <div className="success" role="status">
              <p>
                Match <strong>#{created.data.allocation_id}</strong> created for {num(created.data.quantity_allocated)} servings.
                Donation is now <Status value={created.meta.donation_status} />, request is <Status value={created.meta.request_status} />.
              </p>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

function MatchList({ requestId }) {
  const res = useApi(`/requests/${requestId}/allocations`);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);

  async function advance(allocationId, status) {
    setBusyId(allocationId); setError(null);
    try {
      await api.patch(`/allocations/${allocationId}/status`, { status });
      await res.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusyId(null);
    }
  }

  if (res.loading && !res.data) return <Loading what="matches" />;
  if (res.error) return <ErrorNote error={res.error} />;
  if (!res.data) return null;
  const r = res.meta.request;
  return (
    <>
      <p className="lead-line">
        Request <Link to={`/requests?id=${r.request_id}`}>#{r.request_id}</Link>: {num(res.meta.servings_delivered)} of{' '}
        {num(r.requested_quantity)} servings delivered <Status value={r.status} />
      </p>
      <ErrorNote error={error} />
      {res.data.length === 0 ? <Empty>No matches yet for this request.</Empty> : (
        <Table rowKey="allocation_id" rows={res.data} caption="Matches"
               columns={[
                 { key: 'allocation_id', title: 'Match #', num: true },
                 { key: 'donation_id', title: 'Donation #', num: true },
                 { key: 'donor', title: 'Donor' },
                 { key: 'quantity_allocated', title: 'Servings', num: true, render: (a) => num(a.quantity_allocated) },
                 { key: 'status', title: 'Status', render: (a) => (
                   <><Status value={a.status} /><span className="sub">{dateTime(a.delivered_at || a.picked_up_at || a.allocated_at)}</span></>) },
                 { key: 'next', title: 'Next step', render: (a) => (
                   <div className="btn-row">
                     {NEXT[a.status].length === 0 && <span className="sub">Done</span>}
                     {NEXT[a.status].map(([s, text]) => (
                       <button key={s} type="button" disabled={busyId === a.allocation_id}
                               className={s === 'cancelled' ? 'btn-quiet' : 'btn-small'}
                               onClick={() => advance(a.allocation_id, s)}>{text}</button>
                     ))}
                   </div>) },
               ]} />
      )}
    </>
  );
}
