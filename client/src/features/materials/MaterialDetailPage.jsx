// One material: edit, archive or restore
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import MaterialPicture from './MaterialPicture.jsx';
import PriceHistory from './PriceHistory.jsx';
import MaterialForm from './MaterialForm.jsx';
import { priceText } from './money.js';

export default function MaterialDetailPage() {
  const { id } = useParams();
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`/api/v1/materials/${id}`), [id]);
  const [busy, setBusy] = useState(false);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const m = data.material;
  const archived = m.status === 'archived';

  async function save(form) {
    setData(await api(`/api/v1/materials/${id}`, { method: 'PUT', body: form }));
    toast('Saved');
  }

  async function toggleArchived() {
    setBusy(true);
    try {
      setData(await api(`/api/v1/materials/${id}/${archived ? 'restore' : 'archive'}`, { method: 'POST' }));
      toast(archived ? 'Material restored' : 'Material archived');
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <Link to="/materials" className="back-link">‹ Materials</Link>
      <div className="screen__head">
        <h1>{m.name}</h1>
        {archived && <StatusChip status="archived" />}
      </div>
      <p className="muted">
        {priceText(m)}
        {m.supplierId && <> · <Link to={`/suppliers/${m.supplierId}`}>{m.supplierName}</Link></>}
      </p>
      <MaterialPicture material={m} onChange={setData} />
      <MaterialForm key={m.id} material={m} submitLabel="Save changes" onSave={save} />
      {/* The key reloads the history after the price was saved */}
      <PriceHistory key={`${m.unitPrice} ${m.priceIncludesGst} ${m.supplierId} ${m.unit}`} material={m} />
      <button type="button" className={`btn btn--block ${archived ? 'btn--secondary' : 'btn--danger'}`} disabled={busy} onClick={toggleArchived}>
        {archived ? 'Restore material' : 'Archive material'}
      </button>
    </div>
  );
}
