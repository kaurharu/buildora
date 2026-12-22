// Searchable supplier selector (E2): type a few letters, then tap one
import { useState } from 'react';

const SHOWN = 6;

export default function SupplierPicker({ suppliers, value, onChange, error }) {
  const [q, setQ] = useState('');
  const chosen = suppliers.find((s) => s.id === value);

  if (chosen) {
    return (
      <div className="field">
        <span className="field-title">Supplier</span>
        <div className="list-card">
          <div className="list-card__main">
            <strong>{chosen.businessName}</strong>
            <span className="muted small">{chosen.email}</span>
          </div>
          <button type="button" className="filter" onClick={() => onChange('')}>Change</button>
        </div>
        {error && <p className="field__error">{error}</p>}
      </div>
    );
  }

  const text = q.trim().toLowerCase();
  const matches = suppliers.filter((s) => [s.businessName, s.contactName, s.products].join(' ').toLowerCase().includes(text));
  return (
    <div className="field">
      <label htmlFor="supplier-search">Supplier</label>
      <input id="supplier-search" type="search" autoComplete="off" placeholder="Search name or product" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="picker">
        {matches.slice(0, SHOWN).map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => onChange(s.id)}>
              <strong>{s.businessName}</strong> <span className="muted small">{s.products || s.email}</span>
            </button>
          </li>
        ))}
      </ul>
      {matches.length === 0 && <p className="field__hint">No supplier matches “{q.trim()}”.</p>}
      {matches.length > SHOWN && <p className="field__hint">{matches.length - SHOWN} more. Keep typing to narrow it down.</p>}
      {error && <p className="field__error">{error}</p>}
    </div>
  );
}
