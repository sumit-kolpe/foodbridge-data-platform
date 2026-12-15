import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../api';
import { useApi } from '../hooks';
import { dateTime, fromInput, inputPlusHours, num } from '../format';
import CategorySelect from '../components/CategorySelect';
import { Empty, ErrorNote, Field, Loading, Panel, PickupClock, Status, Table } from '../components/ui';

// Donations page: the claimable-food feed (Q2) and the "post surplus food" form (A4).
export default function Donations({ asOf }) {
  const [category, setCategory] = useState('');
  const [limit, setLimit] = useState(50);
  const feed = useApi(`/donations/available${qs({ category_id: category, limit })}`);

  return (
    <div className="page">
      <header className="page-head">
        <h1>Donations</h1>
        <p>Surplus food that can still be picked up, and a form for donors to post more.</p>
      </header>

      <div className="grid-main-side">
        <Panel title="Ready for pickup"
               intro="Sorted by pickup deadline. The bar shows how much of the pickup window is left."
               actions={(
                 <>
                   <label className="inline-field">Category
                     <CategorySelect value={category} onChange={setCategory} allLabel="All categories" />
                   </label>
                   <label className="inline-field">Show
                     <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                       <option value={20}>20</option><option value={50}>50</option><option value={200}>200</option>
                     </select>
                   </label>
                 </>
               )}
>
          <ErrorNote error={feed.error} onRetry={feed.reload} />
          {feed.loading && !feed.data && <Loading what="donations" />}
          {feed.data && feed.data.length === 0 && (
            <Empty>Nothing in this category is waiting for pickup. Try another category or post a donation.</Empty>
          )}
          {feed.data && feed.data.length > 0 && (
            <Table rowKey="donation_id" rows={feed.data} caption="Donations ready for pickup"
                   columns={[
                     { key: 'category_name', title: 'Food', render: (r) => (
                       <><strong>{r.category_name}</strong><span className="sub">#{r.donation_id} · {r.storage_type}</span></>) },
                     { key: 'donor', title: 'Donor', render: (r) => (
                       <><Link to={`/organizations/${r.donor_org_id}`}>{r.donor}</Link>
                         <span className="sub">ZIP {r.donor_zip || '–'}</span></>) },
                     { key: 'remaining_servings', title: 'Servings left', num: true,
                       render: (r) => (<>{num(r.remaining_servings)} of {num(r.quantity)}
                         <span className="sub"><Status value={r.status} /></span></>) },
                     { key: 'clock', title: 'Pickup window', render: (r) => (
                       <><PickupClock postedAt={r.donated_at} deadline={r.pickup_deadline} now={asOf} />
                         <span className="sub">until {dateTime(r.pickup_deadline)}</span></>) },
                     { key: 'act', title: '', render: (r) => (
                       <Link className="btn-small" to={`/allocations?donation_id=${r.donation_id}`}>Match</Link>) },
                   ]} />
          )}
        </Panel>

        <PostDonation asOf={asOf} onPosted={feed.reload} />
      </div>
    </div>
  );
}

function PostDonation({ asOf, onPosted }) {
  const [form, setForm] = useState({ donor_org_id: '', category_id: '', quantity: '', pickup_deadline: '', expires_at: '' });
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target ? e.target.value : e }));

  // sensible defaults once the API clock is known: pickup in 6 h, expiry in 24 h
  useEffect(() => {
    if (asOf && !form.pickup_deadline) {
      setForm((f) => ({ ...f, pickup_deadline: inputPlusHours(asOf, 6), expires_at: inputPlusHours(asOf, 24) }));
    }
  }, [asOf]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(null); setResult(null);
    try {
      const res = await api.post('/donations', {
        donor_org_id: Number(form.donor_org_id), category_id: Number(form.category_id),
        quantity: Number(form.quantity),
        pickup_deadline: fromInput(form.pickup_deadline), expires_at: fromInput(form.expires_at),
      });
      setResult(res.data);
      onPosted();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Post surplus food" intro="For donors: list food that pantries and meal sites can collect.">
      <form className="form" onSubmit={submit}>
        <Field label="Donor organization ID" hint="Find it on the Organizations page (role: donor)." htmlFor="don-org">
          <input id="don-org" type="number" min="1" required value={form.donor_org_id} onChange={set('donor_org_id')} />
        </Field>
        <Field label="Food category" htmlFor="don-cat">
          <CategorySelect id="don-cat" required value={form.category_id} onChange={set('category_id')} />
        </Field>
        <Field label="Servings" htmlFor="don-qty">
          <input id="don-qty" type="number" min="1" max="100000" required value={form.quantity} onChange={set('quantity')} />
        </Field>
        <Field label="Pick up by" htmlFor="don-pickup">
          <input id="don-pickup" type="datetime-local" required value={form.pickup_deadline} onChange={set('pickup_deadline')} />
        </Field>
        <Field label="Food expires" hint="Must be on or after the pickup deadline." htmlFor="don-exp">
          <input id="don-exp" type="datetime-local" required value={form.expires_at} onChange={set('expires_at')} />
        </Field>
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Posting…' : 'Post donation'}</button>
      </form>
      <ErrorNote error={error} />
      {result && (
        <div className="success" role="status">
          <p>Donation <strong>#{result.donation_id}</strong> posted: {num(result.quantity)} servings, <Status value={result.status} />.</p>
          <Link className="btn-small" to={`/allocations?donation_id=${result.donation_id}`}>Match it to a request</Link>
        </div>
      )}
    </Panel>
  );
}
