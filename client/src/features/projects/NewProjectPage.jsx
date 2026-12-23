// New project (FR-PRJ-01 to 03), with an optional client and stages from a template
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { may } from '../../config/access.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import ProjectFields, { emptyProject } from './ProjectForm.jsx';
import StagePlanner, { plainStages } from './StagePlanner.jsx';

export default function NewProjectPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [form, setForm] = useState({ ...emptyProject, clientId: '' });
  const [stages, setStages] = useState([]);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const clients = useLoad(() => api('/api/v1/clients'), []);

  async function handleSubmit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    if (stages.some((s) => !s.name.trim())) return setMessage('One of the stages has no name yet.');
    setBusy(true);
    try {
      const res = await api('/api/v1/projects', { method: 'POST', body: { ...form, stages: stages.length ? plainStages(stages) : undefined } });
      navigate(`/projects/${res.project.id}`, { replace: true, state: { justCreated: true } });
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  const activeClients = clients.data?.items.filter((c) => c.status === 'active') || [];

  return (
    <div className="screen narrow">
      <Link to="/projects" className="back-link">‹ Projects</Link>
      <h1>New project</h1>
      <form onSubmit={handleSubmit} noValidate>
        <ErrorBox title={message} />
        <ProjectFields form={form} setForm={setForm} errors={errors} />
        <h2 className="form-section">Client</h2>
        <div className="field">
          <label htmlFor="clientId">Client <span className="muted">(optional)</span></label>
          <select id="clientId" className="select select--block" value={form.clientId} onChange={(e) => setForm((f) => ({ ...f, clientId: e.target.value }))}>
            <option value="">No client yet</option>
            {activeClients.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
          </select>
          <p className="field__hint">The client can then sign in and follow this project's progress. <Link to="/clients/new">Add a new client</Link></p>
        </div>
        {may(user, 'stages') && (
          <section>
            <h2 className="form-section">Stages and jobs <span className="muted">(optional)</span></h2>
            <p className="muted">Start with the usual stages of a trade and change them for this project. You can also do this later.</p>
            <StagePlanner stages={stages} onChange={setStages} />
          </section>
        )}
        <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create project'}</button>
      </form>
    </div>
  );
}
