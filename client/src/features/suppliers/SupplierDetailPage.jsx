// One supplier: call or email, edit, archive or restore
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import SupplierForm from './SupplierForm.jsx';

export default function SupplierDetailPage() {
  const { id } = useParams();
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`/api/v1/suppliers/${id}`), [id]);
  const [busy, setBusy] = useState(false);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const s = data.supplier;
  const archived = s.status === 'archived';

  async function save(form) {
    setData(await api(`/api/v1/suppliers/${id}`, { method: 'PUT', body: form }));
    toast('Saved');
  }

  async function toggleArchived() {
    setBusy(true);
    try {
      setData(await api(`/api/v1/suppliers/${id}/${archived ? 'restore' : 'archive'}`, { method: 'POST' }));
      toast(archived ? 'Supplier restored' : 'Supplier archived');
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <Link to="/suppliers" className="back-link">‹ Suppliers</Link>
      <div className="screen__head">
        <h1>{s.businessName}</h1>
        {archived && <StatusChip status="archived" />}
      </div>
      <p>
        <a href={`mailto:${s.email}`}>{s.email}</a>
        {s.phone && <> · <a href={`tel:${s.phone.replace(/[^\d+]/g, '')}`}>{s.phone}</a></>}
      </p>
      <SupplierForm key={s.id} supplier={s} submitLabel="Save changes" onSave={save} />
      <button type="button" className={`btn btn--block ${archived ? 'btn--secondary' : 'btn--danger'}`} disabled={busy} onClick={toggleArchived}>
        {archived ? 'Restore supplier' : 'Archive supplier'}
      </button>
      {!archived && <p className="muted small center-text">Archived suppliers are hidden from the list. You can restore them at any time.</p>}
    </div>
  );
}
