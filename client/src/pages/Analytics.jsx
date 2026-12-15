import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { qs } from '../api';
import { useApi } from '../hooks';
import { monthLabel, num, pct } from '../format';
import CategorySelect from '../components/CategorySelect';
import { Empty, ErrorNote, Loading, Panel, Table } from '../components/ui';

// Analytics page: one tab per complex query (Q7-Q12).
const TABS = [
  ['trends', 'Supply and demand', 'Q7'],
  ['donors', 'Donor leaderboard', 'Q8'],
  ['zips', 'Gaps by ZIP code', 'Q9'],
  ['loss', 'Avoidable food loss', 'Q10'],
  ['coverage', 'Fully served sites', 'Q11'],
  ['unmet', 'Unmet demand', 'Q12'],
];

export default function Analytics() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'trends';
  return (
    <div className="page">
      <header className="page-head">
        <h1>Analytics</h1>
        <p>Where food is going, where it is missing, and where it is being lost.</p>
      </header>
      <div className="tabs" role="tablist" aria-label="Analyses">
        {TABS.map(([key, name, q]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key}
                  className={tab === key ? 'tab tab-on' : 'tab'} onClick={() => setParams({ tab: key })}>
            {name}<span className="tab-q">{q}</span>
          </button>
        ))}
      </div>
      {tab === 'trends' && <Trends />}
      {tab === 'donors' && <Donors />}
      {tab === 'zips' && <ZipGaps />}
      {tab === 'loss' && <Loss />}
      {tab === 'coverage' && <Coverage />}
      {tab === 'unmet' && <Unmet />}
    </div>
  );
}

function State({ res, what }) {
  return (
    <>
      <ErrorNote error={res.error} onRetry={res.reload} />
      {res.loading && !res.data && <Loading what={what} />}
    </>
  );
}

const axis = { stroke: 'var(--muted)', fontSize: 12 };

// ---- Q7 -------------------------------------------------------------------
function Trends() {
  const [category, setCategory] = useState('');
  const [from, setFrom] = useState('2025-01');
  const [to, setTo] = useState('2026-10'); // Nov 2026 is partial: the snapshot ends Nov 10
  const res = useApi(`/analytics/monthly-fulfillment${qs({ category_id: category, from, to })}`);

  // the query returns one row per month and category; the chart shows monthly totals
  const months = useMemo(() => {
    const m = new Map();
    for (const r of res.data || []) {
      const t = m.get(r.month) || { month: r.month, donated: 0, requested: 0, delivered: 0 };
      t.donated += r.servings_donated; t.requested += r.servings_requested; t.delivered += r.servings_delivered;
      m.set(r.month, t);
    }
    return [...m.values()].map((t) => ({ ...t, met: t.requested ? (100 * t.delivered) / t.requested : null }));
  }, [res.data]);
  const totals = months.reduce((a, t) => ({ d: a.d + t.donated, r: a.r + t.requested, v: a.v + t.delivered }), { d: 0, r: 0, v: 0 });

  return (
    <Panel wide title="Food donated, requested and delivered each month"
           intro="Delivered servings are counted in the month the request was made. November 2026 is partial: the data ends on Nov 10."
           actions={(
             <>
               <label className="inline-field">Category
                 <CategorySelect value={category} onChange={setCategory} allLabel="All categories" />
               </label>
               <label className="inline-field">From <input type="month" value={from} min="2025-01" max={to} onChange={(e) => setFrom(e.target.value)} /></label>
               <label className="inline-field">To <input type="month" value={to} min={from} max="2026-11" onChange={(e) => setTo(e.target.value)} /></label>
             </>
           )}
>
      <State res={res} what="monthly totals" />
      {res.data && months.length === 0 && <Empty>No activity in this period.</Empty>}
      {months.length > 0 && (
        <>
          <p className="lead-line">
            {num(totals.v)} of {num(totals.r)} requested servings were delivered ({pct(totals.r ? (100 * totals.v) / totals.r : 0)}),
            from {num(totals.d)} servings donated.
          </p>
          <div className="chart" style={{ height: 340 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={months} margin={{ left: 8, right: 16, top: 8 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} />
                <YAxis tickFormatter={num} width={70} {...axis} />
                <Tooltip labelFormatter={monthLabel} formatter={(v, n) => [num(v), n]} />
                <Legend />
                <Line type="monotone" dataKey="requested" name="Requested" stroke="var(--beet)" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="donated" name="Donated" stroke="var(--squash)" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="delivered" name="Delivered" stroke="var(--kale)" strokeWidth={2.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </Panel>
  );
}

// ---- Q8 -------------------------------------------------------------------
function Donors() {
  const [minDonations, setMin] = useState(20);
  const [limit, setLimit] = useState(25);
  const res = useApi(`/analytics/donor-leaderboard${qs({ min_donations: minDonations, limit })}`);
  return (
    <Panel wide title="Donors ranked by servings delivered"
           intro="Delivery rate is the share of a donor's servings that reached a site, compared with the platform average."
           actions={(
             <>
               <label className="inline-field">At least
                 <select value={minDonations} onChange={(e) => setMin(Number(e.target.value))}>
                   {[1, 20, 100, 300].map((v) => <option key={v} value={v}>{v} donations</option>)}
                 </select>
               </label>
               <label className="inline-field">Show
                 <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                   {[10, 25, 100].map((v) => <option key={v} value={v}>Top {v}</option>)}
                 </select>
               </label>
             </>
           )}
>
      <State res={res} what="donors" />
      {res.data && (
        <Table rowKey="organization_id" rows={res.data} caption="Donor leaderboard"
               columns={[
                 { key: 'rank_by_delivered', title: 'Rank', num: true },
                 { key: 'organization_name', title: 'Donor', render: (r) => <Link to={`/organizations/${r.organization_id}`}>{r.organization_name}</Link> },
                 { key: 'zip_code', title: 'ZIP' },
                 { key: 'donations', title: 'Donations', num: true, render: (r) => num(r.donations) },
                 { key: 'servings_delivered', title: 'Servings delivered', num: true, render: (r) => num(r.servings_delivered) },
                 { key: 'delivery_rate_pct', title: 'Delivery rate', num: true, render: (r) => pct(r.delivery_rate_pct) },
                 { key: 'vs', title: 'vs. average', num: true, render: (r) => (
                   <span className={r.vs_platform_pct_points >= 0 ? 'tone-good' : 'tone-bad'}>
                     {r.vs_platform_pct_points >= 0 ? '+' : ''}{Number(r.vs_platform_pct_points).toFixed(1)} pts
                   </span>) },
               ]} />
      )}
    </Panel>
  );
}

// ---- Q9 -------------------------------------------------------------------
function ZipGaps() {
  const res = useApi('/analytics/zip-gaps?limit=25');
  return (
    <Panel wide title="ZIP codes with the most unmet need per site"
           intro="Servings requested but never delivered, divided by the number of active recipient sites in the ZIP code."
>
      <State res={res} what="ZIP codes" />
      {res.data && (
        <>
          <div className="chart" style={{ height: 320 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={res.data.slice(0, 15)} margin={{ left: 8, right: 16, top: 8 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="zip_code" {...axis} />
                <YAxis tickFormatter={num} width={70} {...axis} />
                <Tooltip formatter={(v) => [num(v), 'Unmet servings per site']} />
                <Bar dataKey="unmet_per_site" fill="var(--beet)" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <Table rowKey="zip_code" rows={res.data} caption="ZIP code gaps"
                 columns={[
                   { key: 'gap_rank', title: 'Rank', num: true },
                   { key: 'zip_code', title: 'ZIP', render: (r) => <Link to={`/organizations?zip=${r.zip_code}&role=recipient`}>{r.zip_code}</Link> },
                   { key: 'unmet_servings', title: 'Unmet servings', num: true, render: (r) => num(r.unmet_servings) },
                   { key: 'unmet_requests', title: 'Requests short', num: true, render: (r) => num(r.unmet_requests) },
                   { key: 'active_recipient_sites', title: 'Active sites', num: true },
                   { key: 'servings_donated_locally', title: 'Donated locally', num: true, render: (r) => num(r.servings_donated_locally) },
                   { key: 'unmet_per_site', title: 'Unmet per site', num: true, render: (r) => <strong>{num(r.unmet_per_site)}</strong> },
                 ]} />
        </>
      )}
    </Panel>
  );
}

// ---- Q10 ------------------------------------------------------------------
function Loss() {
  const [days, setDays] = useState(14);
  const res = useApi(`/analytics/avoidable-loss${qs({ days, limit: 25 })}`);
  const total = (res.data || []).reduce((s, r) => s + r.avoidable_lost_servings, 0);
  return (
    <Panel wide title="Food that expired while a site was still asking for it"
           intro="Donations whose pickup window closed with servings left, although a request in the same category was open and short."
           actions={(
             <label className="inline-field">Period
               <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                 {[7, 14, 30, 90].map((v) => <option key={v} value={v}>Last {v} days</option>)}
               </select>
             </label>
           )}
>
      <State res={res} what="losses" />
      {res.data && res.data.length === 0 && <Empty>No avoidable loss in this period.</Empty>}
      {res.data && res.data.length > 0 && (
        <>
          <p className="lead-line"><span className="tone-bad">{num(total)} servings</span> could have been placed (top 25 donor and category pairs).</p>
          <Table rows={res.data} caption="Avoidable food loss"
                 columns={[
                   { key: 'category_name', title: 'Food' },
                   { key: 'donor', title: 'Donor', render: (r) => <Link to={`/organizations/${r.donor_org_id}`}>{r.donor}</Link> },
                   { key: 'avoidable_expired_donations', title: 'Expired donations', num: true },
                   { key: 'avoidable_lost_servings', title: 'Servings lost', num: true, render: (r) => num(r.avoidable_lost_servings) },
                 ]} />
        </>
      )}
    </Panel>
  );
}

// ---- Q11 ------------------------------------------------------------------
function Coverage() {
  const [days, setDays] = useState(180);
  const res = useApi(`/analytics/fully-served-recipients${qs({ days })}`);
  return (
    <Panel wide title="Sites that received every kind of food they asked for"
           intro="Active recipients with at least one delivery in every food category they requested in the period."
           actions={(
             <label className="inline-field">Period
               <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                 {[30, 90, 180, 365].map((v) => <option key={v} value={v}>Last {v} days</option>)}
               </select>
             </label>
           )}
>
      <State res={res} what="sites" />
      {res.data && res.data.length === 0 && <Empty>No site was fully served in this period.</Empty>}
      {res.data && res.data.length > 0 && (
        <>
          <p className="lead-line">{num(res.data.length)} sites were fully served.</p>
          <Table rowKey="organization_id" rows={res.data} caption="Fully served recipients"
                 columns={[
                   { key: 'organization_name', title: 'Site', render: (r) => <Link to={`/organizations/${r.organization_id}`}>{r.organization_name}</Link> },
                   { key: 'zip_code', title: 'ZIP' },
                   { key: 'categories_requested', title: 'Categories requested', num: true },
                   { key: 'requests', title: 'Requests', num: true, render: (r) => num(r.requests) },
                   { key: 'servings_received', title: 'Servings received', num: true, render: (r) => num(r.servings_received) },
                 ]} />
        </>
      )}
    </Panel>
  );
}

// ---- Q12 ------------------------------------------------------------------
function Unmet() {
  const [days, setDays] = useState(14);
  const res = useApi(`/analytics/unmet-demand${qs({ days })}`);
  return (
    <Panel wide title="Requests that available supply cannot cover"
           intro="Recent requests needing more servings than all compatible donations still have: same category, collectable before the deadline."
           actions={(
             <label className="inline-field">Period
               <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                 {[7, 14, 30].map((v) => <option key={v} value={v}>Last {v} days</option>)}
               </select>
             </label>
           )}
>
      <State res={res} what="shortfalls" />
      {res.data && res.data.length === 0 && <Empty>Every recent request can still be covered.</Empty>}
      {res.data && res.data.length > 0 && (
        <>
          <div className="chart" style={{ height: Math.max(220, res.data.length * 28) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={res.data} layout="vertical" margin={{ left: 8, right: 24 }}>
                <CartesianGrid horizontal={false} stroke="var(--line)" />
                <XAxis type="number" tickFormatter={num} {...axis} />
                <YAxis type="category" dataKey="category_name" width={190} {...axis} />
                <Tooltip formatter={(v) => [num(v), 'Servings short']} />
                <Bar dataKey="total_shortfall_servings" fill="var(--beet)" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <Table rowKey="category_id" rows={res.data} caption="Unmet demand by category"
                 columns={[
                   { key: 'category_name', title: 'Category' },
                   { key: 'unmeetable_requests', title: 'Requests', num: true },
                   { key: 'recipients_affected', title: 'Sites affected', num: true },
                   { key: 'total_shortfall_servings', title: 'Servings short', num: true, render: (r) => num(r.total_shortfall_servings) },
                 ]} />
        </>
      )}
    </Panel>
  );
}
