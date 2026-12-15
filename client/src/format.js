// Display helpers. API timestamps are 'YYYY-MM-DDTHH:MM:SS' without a time zone;
// they are formatted as wall-clock times exactly as stored.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const num = (n) => (n === null || n === undefined ? '–' : Number(n).toLocaleString('en-US'));

export const pct = (n) => (n === null || n === undefined ? '–' : `${Number(n).toFixed(1)}%`);

function parts(ts) {
  const m = String(ts || '').match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  return m ? { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5] } : null;
}

export function dateTime(ts) {
  const p = parts(ts);
  if (!p) return '–';
  return `${MONTHS[p.mo - 1]} ${p.d}, ${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`;
}

export function date(ts) {
  const p = parts(ts);
  return p ? `${MONTHS[p.mo - 1]} ${p.d}, ${p.y}` : '–';
}

export function monthLabel(ym) {
  const [y, m] = String(ym).split('-');
  return `${MONTHS[Number(m) - 1]} ${String(y).slice(2)}`;
}

/** Milliseconds between two API timestamps (b - a). */
export function diffMs(a, b) {
  const toMs = (ts) => Date.parse(String(ts).replace(' ', 'T') + 'Z');
  return toMs(b) - toMs(a);
}

export function duration(ms) {
  if (ms <= 0) return 'closed';
  const h = ms / 3600000;
  if (h < 1) return `${Math.round(ms / 60000)} min left`;
  if (h < 48) return `${Math.floor(h)} h ${Math.round((h % 1) * 60)} min left`;
  return `${Math.round(h / 24)} days left`;
}

/** 'YYYY-MM-DDTHH:MM' value for <input type="datetime-local"> -> API timestamp. */
export const fromInput = (v) => (v ? `${v.replace('T', ' ')}:00` : '');

/** API timestamp + hours -> <input type="datetime-local"> value. */
export function inputPlusHours(ts, hours) {
  const ms = Date.parse(String(ts).replace(' ', 'T') + 'Z') + hours * 3600000;
  return new Date(ms).toISOString().slice(0, 16);
}

export const label = (s) => String(s || '').replace(/_/g, ' ');
