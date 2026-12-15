import { Link, useParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApi } from '../hooks';
import { label, num } from '../format';
import { Empty, ErrorNote, Loading, Panel, Status, Table } from '../components/ui';

// Organization detail: header (A3) and, for donors, the donation profile by category (Q3).
export default function OrganizationDetail() {
  const { id } = useParams();
  const org = useApi(`/organizations/${id}`);
  const isDonor = org.data && org.data.organization_type !== 'recipient';
  const summary = useApi(isDonor ? `/organizations/${id}/donation-summary` : null);

  if (org.loading && !org.data) return <div className="page"><Loading what="organization" /></div>;
  if (org.error) return <div className="page"><ErrorNote error={org.error} /><Link to="/organizations">Back to organizations</Link></div>;
  if (!org.data) return null;
  const o = org.data;

  return (
    <div className="page">
      <p className="crumb"><Link to="/organizations">Organizations</Link></p>
      <header className="page-head">
        <h1>{o.organization_name}</h1>
        <p>
          {label(o.organization_type)} · {o.address}, {o.city} {o.zip_code || ''} · <Status value={o.status} />
        </p>
        {o.contact_information && <p className="sub">{o.contact_information}</p>}
        <p className="sub">{o.organization_id <= 346 ? 'Listed by the City of Philadelphia.' : 'Registered on FoodBridge.'}</p>
      </header>

      {isDonor ? (
        <Panel wide title="What this donor gives" intro="All donations, by food category."
>
          <ErrorNote error={summary.error} />
          {summary.loading && !summary.data && <Loading what="donations" />}
          {summary.data && summary.data.length === 0 && <Empty>This organization has not posted any donations yet.</Empty>}
          {summary.data && summary.data.length > 0 && (
            <>
              <p className="lead-line">
                {num(summary.meta.total_donations)} donations, {num(summary.meta.total_servings_donated)} servings in total.
              </p>
              <div className="chart" style={{ height: Math.max(180, summary.data.length * 30) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.data} layout="vertical" margin={{ left: 8, right: 24 }}>
                    <CartesianGrid horizontal={false} stroke="var(--line)" />
                    <XAxis type="number" tickFormatter={num} stroke="var(--muted)" fontSize={12} />
                    <YAxis type="category" dataKey="category_name" width={190} stroke="var(--muted)" fontSize={12} />
                    <Tooltip formatter={(v) => [num(v), 'Servings donated']} />
                    <Bar dataKey="servings_donated" fill="var(--kale)" radius={[0, 3, 3, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <Table rowKey="category_id" rows={summary.data} caption="Donations by category"
                     columns={[
                       { key: 'category_name', title: 'Category' },
                       { key: 'donations', title: 'Donations', num: true, render: (r) => num(r.donations) },
                       { key: 'servings_donated', title: 'Servings', num: true, render: (r) => num(r.servings_donated) },
                       { key: 'avg_servings', title: 'Average per donation', num: true, render: (r) => num(r.avg_servings) },
                     ]} />
            </>
          )}
        </Panel>
      ) : (
        <Panel wide title="A recipient site">
          <p>
            This organization receives food. Post a request for it on the{' '}
            <Link to="/requests">Requests page</Link> using organization ID {o.organization_id}.
          </p>
        </Panel>
      )}
    </div>
  );
}
