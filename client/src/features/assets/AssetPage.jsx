// One asset: edit, archive or restore
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import AssetBookings from './AssetBookings.jsx';
import AssetHistory from './AssetHistory.jsx';
import AssetChecks from './AssetChecks.jsx';
import AssetForm from './AssetForm.jsx';
import { CATEGORIES } from './labels.js';

export default function AssetPage() {
  const { id } = useParams();
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`/api/v1/assets/${id}`), [id]);
  const [busy, setBusy] = useState(false);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const a = data.asset;
  const archived = a.status === 'archived';

  async function save(form) {
    setData(await api(`/api/v1/assets/${id}`, { method: 'PUT', body: form }));
    toast('Saved');
  }

  async function toggleArchived() {
    setBusy(true);
    try {
      setData(await api(`/api/v1/assets/${id}/${archived ? 'restore' : 'archive'}`, { method: 'POST' }));
      toast(archived ? 'Asset restored' : 'Asset archived');
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <Link to="/assets" className="back-link">‹ Assets</Link>
      <div className="screen__head">
        <h1>{a.name}</h1>
        {archived && <StatusChip status="archived" />}
      </div>
      <p className="muted">{a.number} · {CATEGORIES[a.category]}</p>
      {!archived && <AssetBookings assetId={a.id} />}
      {!archived && <AssetChecks assetId={a.id} />}
      <AssetHistory assetId={a.id} />
      <AssetForm key={a.id} asset={a} submitLabel="Save changes" onSave={save} />
      <button type="button" className={`btn btn--block ${archived ? 'btn--secondary' : 'btn--danger'}`} disabled={busy} onClick={toggleArchived}>
        {archived ? 'Restore asset' : 'Archive asset'}
      </button>
      {!archived && <p className="muted small center-text">Archive it when it is sold or broken. You can restore it at any time.</p>}
    </div>
  );
}
