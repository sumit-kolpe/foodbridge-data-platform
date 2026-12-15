import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApi } from '../hooks';
import { num } from '../format';
import { Empty, ErrorNote, Loading, Panel, PickupClock, Table } from '../components/ui';

// Dashboard: platform KPIs (Q5), food about to run out of pickup time (Q2),
// demand by category (Q6) and categories where demand cannot be met (Q12).
export default function Dashboard({ asOf }) {
  const kpis = useApi('/dashboard/kpis');
  const expiring = useApi('/donations/available?limit=6');
  const [days, setDays] = useState(30);
  const demand = useApi(`/categories/demand?days=${days}`);
  const unmet = useApi('/analytics/unmet-demand?days=14');
  const k = kpis.data;

  return (
    <div className="page">
      <section className="hero" aria-labelledby="hero-title">
        {kpis.error && <ErrorNote error={kpis.error} onRetry={kpis.reload} />}
        {k ? <Headline k={k} asOf={asOf} /> : !kpis.error && <Loading what="headline numbers" />}
      </section>

      <div className="grid-2">
        <Panel title="Pick up soon" intro="Donations whose pickup window closes first."
               actions={<Link className="btn-quiet" to="/donations">All donations</Link>}
>
          {expiring.loading && !expiring.data && <Loading what="donations" />}
          <ErrorNote error={expiring.error} />
          {expiring.data && expiring.data.length === 0 && <Empty>No food is waiting for pickup right now.</Empty>}
          <ul className="pickup-list">
            {(expiring.data || []).map((d) => (
              <li key={d.donation_id}>
                <div className="pickup-main">
                  <strong>{num(d.remaining_servings)} servings · {d.category_name}</strong>
                  <span>{d.donor}</span>
                </div>
                <PickupClock postedAt={d.donated_at} deadline={d.pickup_deadline} now={asOf} />
                <Link className="btn-small" to={`/allocations?donation_id=${d.donation_id}`}>Match</Link>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Demand that supply cannot cover"
               intro="Last 14 days: requests needing more than every compatible donation still has."
               actions={<Link className="btn-quiet" to="/analytics?tab=unmet">Details</Link>}
>
          {unmet.loading && !unmet.data && <Loading what="shortfalls" />}
          <ErrorNote error={unmet.error} />
          {unmet.data && unmet.data.length === 0 && <Empty>Every recent request can still be covered.</Empty>}
          {unmet.data && unmet.data.length > 0 && (
            <Table rowKey="category_id" rows={unmet.data.slice(0, 6)} caption="Shortfall by category"
                   columns={[
                     { key: 'category_name', title: 'Category' },
                     { key: 'unmeetable_requests', title: 'Requests', num: true, render: (r) => num(r.unmeetable_requests) },
                     { key: 'total_shortfall_servings', title: 'Servings short', num: true,
                       render: (r) => <span className="tone-bad">{num(r.total_shortfall_servings)}</span> },
                   ]} />
          )}
        </Panel>
      </div>

      <Panel title="What sites are asking for" wide
             intro="Servings requested per food category."
             actions={(
               <label className="inline-field">
                 Period
                 <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                   <option value={7}>Last 7 days</option>
                   <option value={30}>Last 30 days</option>
                   <option value={90}>Last 90 days</option>
                 </select>
               </label>
             )}
>
        <ErrorNote error={demand.error} />
        {demand.loading && !demand.data && <Loading what="demand" />}
        {demand.data && (
          <div className="chart" style={{ height: Math.max(260, demand.data.length * 24) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={demand.data} layout="vertical" margin={{ left: 8, right: 24 }}>
                <CartesianGrid horizontal={false} stroke="var(--line)" />
                <XAxis type="number" tickFormatter={num} stroke="var(--muted)" fontSize={12} />
                <YAxis type="category" dataKey="category_name" width={190} stroke="var(--muted)" fontSize={12} />
                <Tooltip formatter={(v) => [num(v), 'Servings requested']} />
                <Bar dataKey="servings_requested" fill="var(--kale)" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Panel>
    </div>
  );
}

// Headline band: servings delivered, plus how every match made so far has ended up.
function Headline({ k, asOf }) {
  const total = Number(k.total_allocations) || 0;
  const delivered = Number(k.delivered_allocations) || 0;
  const cancelled = Number(k.cancelled_allocations) || 0;
  const active = Math.max(total - delivered - cancelled, 0);
  const pct = (v) => (total ? (100 * v) / total : 0);
  const rate = pct(delivered);
  const date = asOf ? new Date(asOf).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : null;

  return (
    <div className="hero-band">
      <div className="hero-lead">
        <p className="hero-figure" id="hero-title">{num(k.servings_delivered)}</p>
        <p className="hero-text">
          servings of rescued food delivered to Philadelphia pantries, shelters and meal sites
          {date ? ` as of ${date}.` : '.'}
        </p>
      </div>

      <div className="hero-outcome">
        <p className="hero-rate"><strong>{rate.toFixed(1)}%</strong> of {num(total)} matches delivered</p>
        <div className="outcome-bar" role="img"
             aria-label={`${num(delivered)} delivered, ${num(active)} in progress, ${num(cancelled)} cancelled`}>
          <span className="seg-delivered" style={{ width: `${pct(delivered)}%` }} />
          <span className="seg-active" style={{ width: `${pct(active)}%` }} />
          <span className="seg-cancelled" style={{ width: `${pct(cancelled)}%` }} />
        </div>
        <dl className="hero-stats">
          <div><dt><i className="dot dot-delivered" />Delivered</dt><dd>{num(delivered)}</dd></div>
          <div><dt><i className="dot dot-active" />In progress</dt><dd>{num(active)}</dd></div>
          <div><dt><i className="dot dot-cancelled" />Cancelled</dt><dd>{num(cancelled)}</dd></div>
          <div><dt>Servings on their way</dt><dd>{num(k.servings_in_transit)}</dd></div>
        </dl>
      </div>
    </div>
  );
}
