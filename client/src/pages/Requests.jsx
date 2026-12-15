import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useApi, useApiClock } from '../hooks';
import { dateTime, fromInput, inputPlusHours, num } from '../format';
import CategorySelect from '../components/CategorySelect';
import { Empty, ErrorNote, Field, Loading, Panel, Status, Table } from '../components/ui';

// Requests page: post a food request (A5), track one request's deliveries (Q4).
export default function Requests() {
  const [params, setParams] = useSearchParams();
  const tracked = params.get('id') || '';
  const [lookup, setLookup] = useState(tracked);
  useEffect(() => setLookup(tracked), [tracked]);

  return (
    <div className="page">
      <header className="page-head">
        <h1>Requests</h1>
        <p>Pantries, shelters and meal sites ask for food here and follow who is supplying it.</p>
      </header>
      <div className="grid-main-side">
        <Panel title="Track a request" intro="Enter a request number to see every match and delivery for it.">
          <form className="inline-form" onSubmit={(e) => { e.preventDefault(); setParams(lookup ? { id: lookup } : {}); }}>
            <label className="inline-field">Request #
              <input type="number" min="1" value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="e.g. 100006" />
            </label>
            <button className="btn" type="submit">Show deliveries</button>
          </form>
          {tracked ? <RequestTracker id={tracked} /> : <Empty>Try request 100006, or post a new request and track it.</Empty>}
        </Panel>
        <PostRequest onPosted={(id) => setParams({ id: String(id) })} />
      </div>
    </div>
  );
}

function RequestTracker({ id }) {
  const res = useApi(`/requests/${id}/allocations`);
  if (res.loading && !res.data) return <Loading what="request" />;
  if (res.error) return <ErrorNote error={res.error} />;
  if (!res.data) return null;
  const r = res.meta.request;
  const share = r.requested_quantity ? Math.min(1, res.meta.servings_delivered / r.requested_quantity) : 0;
  return (
    <div className="tracker">
      <div className="tracker-head">
        <div>
          <h3>Request #{r.request_id}</h3>
          <p>
            <Link to={`/organizations/${r.recipient_org_id}`}>Organization #{r.recipient_org_id}</Link>
            {' '}asked for {num(r.requested_quantity)} servings, needed by {dateTime(r.needed_by)}.
          </p>
        </div>
        <Status value={r.status} />
      </div>
      <div className="meter" aria-label={`${Math.round(share * 100)}% delivered`}>
        <div className="meter-fill" style={{ width: `${share * 100}%` }} />
      </div>
      <p className="meter-note">
        {num(res.meta.servings_delivered)} delivered · {num(res.meta.servings_allocated)} matched of {num(r.requested_quantity)} requested
      </p>
      {res.data.length === 0 ? (
        <Empty>No food has been matched to this request yet. <Link to={`/allocations?request_id=${r.request_id}`}>Match food to it</Link>.</Empty>
      ) : (
        <Table rowKey="allocation_id" rows={res.data} caption="Allocations for this request"
               columns={[
                 { key: 'allocation_id', title: 'Match #', num: true },
                 { key: 'donor', title: 'Donor', render: (a) => <Link to={`/organizations/${a.donor_org_id}`}>{a.donor}</Link> },
                 { key: 'quantity_allocated', title: 'Servings', num: true, render: (a) => num(a.quantity_allocated) },
                 { key: 'status', title: 'Status', render: (a) => <Status value={a.status} /> },
                 { key: 'allocated_at', title: 'Matched', render: (a) => dateTime(a.allocated_at) },
                 { key: 'picked_up_at', title: 'Picked up', render: (a) => dateTime(a.picked_up_at) },
                 { key: 'delivered_at', title: 'Delivered', render: (a) => dateTime(a.delivered_at) },
               ]} />
      )}
    </div>
  );
}

function PostRequest({ onPosted }) {
  const asOf = useApiClock();
  const [form, setForm] = useState({ recipient_org_id: '', category_id: '', requested_quantity: '', needed_by: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target ? e.target.value : e }));

  useEffect(() => {
    if (asOf && !form.needed_by) setForm((f) => ({ ...f, needed_by: inputPlusHours(asOf, 24) }));
  }, [asOf]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(null); setDone(null);
    try {
      const res = await api.post('/requests', {
        recipient_org_id: Number(form.recipient_org_id), category_id: Number(form.category_id),
        requested_quantity: Number(form.requested_quantity), needed_by: fromInput(form.needed_by),
      });
      setDone(res.data);
      onPosted(res.data.request_id);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Request food" intro="For recipient sites: say what you need and by when.">
      <form className="form" onSubmit={submit}>
        <Field label="Recipient organization ID" hint="Find it on the Organizations page (role: recipient)." htmlFor="req-org">
          <input id="req-org" type="number" min="1" required value={form.recipient_org_id} onChange={set('recipient_org_id')} />
        </Field>
        <Field label="Food category" htmlFor="req-cat">
          <CategorySelect id="req-cat" required value={form.category_id} onChange={set('category_id')} />
        </Field>
        <Field label="Servings needed" htmlFor="req-qty">
          <input id="req-qty" type="number" min="1" max="100000" required value={form.requested_quantity} onChange={set('requested_quantity')} />
        </Field>
        <Field label="Needed by" htmlFor="req-by">
          <input id="req-by" type="datetime-local" required value={form.needed_by} onChange={set('needed_by')} />
        </Field>
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button>
      </form>
      <ErrorNote error={error} />
      {done && (
        <div className="success" role="status">
          <p>Request <strong>#{done.request_id}</strong> sent. It is shown on the left.</p>
          <Link className="btn-small" to={`/allocations?request_id=${done.request_id}`}>Find food for it</Link>
        </div>
      )}
    </Panel>
  );
}
