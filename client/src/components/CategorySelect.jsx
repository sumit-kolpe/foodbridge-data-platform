import { useApi } from '../hooks';

/** Food-category dropdown filled from GET /categories (A2). */
export default function CategorySelect({ value, onChange, id, allLabel, required }) {
  const { data } = useApi('/categories');
  return (
    <select id={id} value={value ?? ''} required={required}
            onChange={(e) => onChange(e.target.value ? Number(e.target.value) : '')}>
      {allLabel !== undefined && <option value="">{allLabel}</option>}
      {allLabel === undefined && <option value="" disabled>Choose a category</option>}
      {(data || []).map((c) => (
        <option key={c.category_id} value={c.category_id}>{c.category_name}</option>
      ))}
    </select>
  );
}
