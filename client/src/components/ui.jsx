// Small shared UI pieces used across pages.
import { diffMs, duration, label } from '../format';

/** Section with a title, optional controls on the right. */
export function Panel({ title, intro, actions, timing, query, children, wide }) {
  return (
    <section className={`panel${wide ? ' panel-wide' : ''}`}>
      <header className="panel-head">
        <div>
          <h2>{title}</h2>
          {intro && <p className="panel-intro">{intro}</p>}
        </div>
        {actions && <div className="panel-actions">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

export function Loading({ what = 'data' }) {
  return <p className="state" role="status">Loading {what}…</p>;
}

export function ErrorNote({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="error-note" role="alert">
      <p>{error.message}</p>
      {error.details && (
        <ul>
          {Object.entries(error.details).map(([k, v]) => (
            <li key={k}>{label(k)}: {Array.isArray(v) ? v.join(', ') || 'none' : String(v)}</li>
          ))}
        </ul>
      )}
      {onRetry && <button type="button" className="btn-quiet" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function Empty({ children }) {
  return <p className="state">{children}</p>;
}

const STATUS_TONE = {
  available: 'good', partially_allocated: 'warn', fully_allocated: 'done', expired: 'bad', cancelled: 'muted',
  open: 'good', partially_fulfilled: 'warn', fulfilled: 'done',
  pending: 'warn', confirmed: 'good', picked_up: 'good', delivered: 'done',
  active: 'good', inactive: 'muted',
};

export function Status({ value }) {
  return <span className={`status status-${STATUS_TONE[value] || 'muted'}`}>{label(value)}</span>;
}

/**
 * Pickup clock: how much of the pickup window is left (posted -> deadline),
 * relative to the API clock. Turns squash-yellow under 25%.
 */
export function PickupClock({ postedAt, deadline, now }) {
  if (!now) return null;
  const total = diffMs(postedAt, deadline);
  const left = diffMs(now, deadline);
  const share = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  const urgent = share < 0.25;
  return (
    <div className={`clock${urgent ? ' clock-urgent' : ''}`} title={`Pickup deadline: ${deadline}`}>
      <div className="clock-track" aria-hidden="true">
        <div className="clock-fill" style={{ width: `${share * 100}%` }} />
      </div>
      <span>{duration(left)}</span>
    </div>
  );
}

/** Simple table: columns = [{ key, title, render?, num? }] */
export function Table({ columns, rows, rowKey, onRowClick, caption }) {
  return (
    <div className="table-wrap">
      <table>
        {caption && <caption className="visually-hidden">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => <th key={c.key} className={c.num ? 'num' : undefined} scope="col">{c.title}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={rowKey ? r[rowKey] : i}
                className={onRowClick ? 'clickable' : undefined}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                onKeyDown={onRowClick ? (e) => { if (e.key === 'Enter') onRowClick(r); } : undefined}
                tabIndex={onRowClick ? 0 : undefined}>
              {columns.map((c) => (
                <td key={c.key} className={c.num ? 'num' : undefined}>
                  {c.render ? c.render(r) : r[c.key] ?? '–'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Field({ label: text, hint, children, htmlFor }) {
  return (
    <label className="field" htmlFor={htmlFor}>
      <span className="field-label">{text}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}
