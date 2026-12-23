// Add a trade to a project (CR-06)
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import PackageForm from './PackageForm.jsx';

export default function NewPackagePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error } = useLoad(() => api(`/api/v1/projects/${id}`), [id]);
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;

  async function save(body) {
    const { workPackage } = await api(`/api/v1/projects/${id}/work-packages`, { method: 'POST', body });
    toast(`${workPackage.trade.name} added`);
    navigate(`/work-packages/${workPackage.id}`, { replace: true });
  }

  return (
    <div className="screen narrow">
      <Link to={`/projects/${id}?tab=subcontractors`} className="back-link">‹ {data.project.name}</Link>
      <h1>Add a trade</h1>
      <PackageForm stages={data.stages} submitLabel="Add trade" onSave={save} />
    </div>
  );
}
