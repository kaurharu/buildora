// Add a machine, vehicle or tool (G1)
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useToast } from '../../components/Toast.jsx';
import AssetForm from './AssetForm.jsx';

export default function NewAssetPage() {
  const navigate = useNavigate();
  const toast = useToast();

  async function save(form) {
    const { asset } = await api('/api/v1/assets', { method: 'POST', body: form });
    toast(`Added as ${asset.number}`);
    navigate(`/assets/${asset.id}`, { replace: true });
  }

  return (
    <div className="screen narrow">
      <Link to="/assets" className="back-link">‹ Assets</Link>
      <h1>Add asset</h1>
      <AssetForm submitLabel="Add asset" onSave={save} />
    </div>
  );
}
