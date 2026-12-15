import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { qs } from '../api';
import { useApi } from '../hooks';
import { label, num } from '../format';
import { Empty, ErrorNote, Loading, Panel, Status, Table } from '../components/ui';

// Organizations page: directory search with filters and paging (Q1).
export default function Organizations() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const filters = {
    role: params.get('role') || '', status: params.get('status') || '', zip: params.get('zip') || '',
    search: params.get('search') || '', page: Number(params.get('page') || 1),
  };
  const [draft, setDraft] = useState(filters);
  const res = useApi(`/organizations${qs({ ...filters, page_size: 25 })}`);

  const apply = (next) => setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v !== '' && v !== 1)));

  return (
    <div className="page">
      <header className="page-head">
        <h1>Organizations</h1>
        <p>
          Every donor and recipient on FoodBridge. Sites numbered 1–346 come from the City of Philadelphia's
          free food and meal sites list.
        </p>
      </header>
      <Panel wide title="Find an organization">
        <form className="filter-bar" onSubmit={(e) => { e.preventDefault(); apply({ ...draft, page: 1 }); }}>
          <label className="inline-field">Name contains
            <input value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} placeholder="e.g. church" />
          </label>
          <label className="inline-field">Role
            <select value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value })}>
              <option value="">Any</option><option value="donor">Donors</option><option value="recipient">Recipients</option>
            </select>
          </label>
          <label className="inline-field">Status
            <select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}>
              <option value="">Any</option><option value="active">Active</option><option value="inactive">Inactive</option>
            </select>
          </label>
          <label className="inline-field">ZIP
            <input value={draft.zip} inputMode="numeric" maxLength={5} size={6}
                   onChange={(e) => setDraft({ ...draft, zip: e.target.value })} placeholder="19140" />
          </label>
          <button className="btn" type="submit">Search</button>
          <button className="btn-quiet" type="button"
                  onClick={() => { const empty = { role: '', status: '', zip: '', search: '', page: 1 }; setDraft(empty); apply(empty); }}>
            Clear
          </button>
        </form>
        <ErrorNote error={res.error} />
        {res.loading && !res.data && <Loading what="organizations" />}
        {res.data && res.data.length === 0 && <Empty>No organization matches these filters.</Empty>}
        {res.data && res.data.length > 0 && (
          <>
            <Table rowKey="organization_id" rows={res.data} caption="Organizations"
                   onRowClick={(o) => navigate(`/organizations/${o.organization_id}`)}
                   columns={[
                     { key: 'organization_id', title: '#', num: true },
                     { key: 'organization_name', title: 'Name', render: (o) => <strong>{o.organization_name}</strong> },
                     { key: 'organization_type', title: 'Role', render: (o) => label(o.organization_type) },
                     { key: 'address', title: 'Address' },
                     { key: 'zip_code', title: 'ZIP' },
                     { key: 'status', title: 'Status', render: (o) => <Status value={o.status} /> },
                   ]} />
            <nav className="pager" aria-label="Pages">
              <button className="btn-quiet" type="button" disabled={filters.page <= 1}
                      onClick={() => apply({ ...filters, page: filters.page - 1 })}>Previous</button>
              <span>Page {res.meta.page} of {num(res.meta.total_pages)} · {num(res.meta.total)} organizations</span>
              <button className="btn-quiet" type="button" disabled={filters.page >= res.meta.total_pages}
                      onClick={() => apply({ ...filters, page: filters.page + 1 })}>Next</button>
            </nav>
          </>
        )}
      </Panel>
    </div>
  );
}
