// The services and papers of one machine (G3)
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import CheckForm from './CheckForm.jsx';
import CheckRows from './CheckRows.jsx';

export default function AssetChecks({ assetId }) {
  const toast = useToast();
  const url = `/api/v1/assets/${assetId}/checks`;
  const { data, error, reload } = useLoad(() => api(url), [url]);
  const [adding, setAdding] = useState(false);
  if (error) return <p className="field__error">{error.message}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <section className="card" aria-label="Services and papers">
      <h2 className="card__title">Services and papers</h2>
      {data.items.length === 0 && !adding && <p className="muted">Add the next service, the rego or the insurance. You get a reminder 14 days before.</p>}
      <CheckRows items={data.items} />
      {adding
        ? <CheckForm submitLabel="Add" onCancel={() => setAdding(false)} onSave={async (body) => { await api(url, { method: 'POST', body }); setAdding(false); toast('Added'); await reload(); }} />
        : <button type="button" className="btn btn--secondary btn--block" onClick={() => setAdding(true)}>+ Add a service or paper</button>}
    </section>
  );
}
