// Trade categories (FR-PLT-07): add, rename, archive
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import StatusChip from '../../components/StatusChip.jsx';
import { useToast } from '../../components/Toast.jsx';

export default function TradesPage() {
  const toast = useToast();
  const { data, reload } = useLoad(() => api('/api/v1/admin/trade-categories'));
  const [name, setName] = useState('');
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);

  async function add(e) {
    e.preventDefault();
    setError(null);
    try {
      await api('/api/v1/admin/trade-categories', { method: 'POST', body: { name } });
      setName('');
      toast('Trade added');
      reload();
    } catch (err) {
      setError(err.fields?.name || err.message);
    }
  }

  async function save(id, body) {
    try {
      await api(`/api/v1/admin/trade-categories/${id}`, { method: 'PATCH', body });
      setEditing(null);
      reload();
    } catch (err) {
      toast(err.fields?.name || err.message);
    }
  }

  return (
    <div className="screen narrow">
      <h1>Trade categories</h1>
      <form className="inline-form" onSubmit={add} noValidate>
        <input aria-label="New trade name" placeholder="New trade, for example Glazier" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn--primary" type="submit">Add</button>
      </form>
      {error && <p className="field__error">{error}</p>}

      <ul className="list">
        {data?.items.map((t) => (
          <li key={t.id} className="list-card">
            {editing?.id === t.id ? (
              <form className="inline-form grow" onSubmit={(e) => { e.preventDefault(); save(t.id, { name: editing.name }); }}>
                <input aria-label={`Rename ${t.name}`} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                <button className="btn btn--primary" type="submit">Save</button>
              </form>
            ) : (
              <>
                <div className="list-card__main">
                  <strong>{t.name}</strong>
                  <span className="muted small">{t.tenantCount} {t.tenantCount === 1 ? 'contractor' : 'contractors'}</span>
                </div>
                {t.status === 'archived' && <StatusChip status="archived" />}
                <button type="button" className="btn btn--link" onClick={() => setEditing({ id: t.id, name: t.name })}>Rename</button>
                <button type="button" className="btn btn--link" onClick={() => save(t.id, { status: t.status === 'active' ? 'archived' : 'active' })}>
                  {t.status === 'active' ? 'Archive' : 'Restore'}
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="muted small">An archived trade is hidden from new selections but stays on contractors that already use it.</p>
    </div>
  );
}
