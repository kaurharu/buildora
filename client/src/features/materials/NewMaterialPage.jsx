// Add a material to the library (E3)
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useToast } from '../../components/Toast.jsx';
import MaterialForm from './MaterialForm.jsx';

export default function NewMaterialPage() {
  const navigate = useNavigate();
  const toast = useToast();

  async function save(form) {
    const { material } = await api('/api/v1/materials', { method: 'POST', body: form });
    toast('Material added');
    navigate(`/materials/${material.id}`, { replace: true });
  }

  return (
    <div className="screen narrow">
      <Link to="/materials" className="back-link">‹ Materials</Link>
      <h1>Add material</h1>
      <MaterialForm submitLabel="Add material" onSave={save} />
    </div>
  );
}
