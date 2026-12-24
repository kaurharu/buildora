// Details: edit the project, mark Completed, Close (owner only) or Delete (FR-PRJ-02, 06 to 08)
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { may } from '../../config/access.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import { useToast } from '../../components/Toast.jsx';
import ProjectClient from './ProjectClient.jsx';
import ProjectFields, { fromProject } from './ProjectForm.jsx';
import { PROPERTY_TYPES, address, formatDay } from './labels.js';

function ReadOnly({ p, showClient }) {
  const rows = [
    ['Address', address(p)],
    ['Client', showClient && p.clientNames],
    ['Start date', formatDay(p.startDate)],
    ['Target end date', formatDay(p.targetEndDate)],
    ['Property type', PROPERTY_TYPES[p.propertyType]],
    ['NCC building class', p.nccClass && `Class ${p.nccClass}`],
    ['Clock-in area', p.geofenceM && p.latitude != null && `${p.geofenceM} m around the map pin`],
    ['Crew needed', p.crewNeeded],
    ['Notes', p.notes],
  ].filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false);
  return (
    <dl className="details card">
      {rows.map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}
    </dl>
  );
}

export default function DetailsTab({ data, onChange }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const { project: p, permissions } = data;
  const [form, setForm] = useState(() => fromProject(p));
  const [editing, setEditing] = useState(false);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [confirm, setConfirm] = useState(null);

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    try {
      onChange(await api(`/api/v1/projects/${p.id}`, { method: 'PATCH', body: form }));
      setEditing(false);
      toast('Project saved');
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
    }
  }

  async function act(kind) {
    setConfirm(null);
    try {
      if (kind === 'delete') {
        await api(`/api/v1/projects/${p.id}`, { method: 'DELETE' });
        toast('Project deleted');
        navigate('/projects', { replace: true });
        return;
      }
      onChange(await api(`/api/v1/projects/${p.id}/${kind}`, { method: 'POST' }));
      toast(kind === 'close' ? 'Project closed' : 'Project marked completed');
    } catch (err) {
      toast(err.message);
    }
  }

  if (editing) {
    return (
      <div className="narrow">
        <ProjectClient data={data} onChange={onChange} />
        <form onSubmit={save} noValidate>
          <ErrorBox title={message} />
          <ProjectFields form={form} setForm={setForm} errors={errors} />
          <div className="row">
            <button type="button" className="btn btn--secondary" onClick={() => { setEditing(false); setForm(fromProject(p)); }}>Cancel</button>
            <button type="submit" className="btn btn--primary">Save changes</button>
          </div>
        </form>
      </div>
    );
  }

  const CONFIRM = {
    complete: ['Mark this project completed?', 'Its health shows On track from now on.', 'Mark completed'],
    close: ['Close this project?', 'It becomes read-only for everyone, and the client keeps a read-only archived view. This cannot be undone.', 'Close project'],
    delete: ['Delete this project?', 'Its stages and jobs are deleted too. This cannot be undone.', 'Delete project'],
  };

  return (
    <div>
      {permissions.canManage && <ProjectClient data={data} onChange={onChange} />}
      <ReadOnly p={p} showClient={!permissions.canManage} />
      {permissions.canManage && <button type="button" className="btn btn--secondary btn--block" onClick={() => setEditing(true)}>Edit details</button>}
      {permissions.canManage && may(user, 'budgets') && <Link className="btn btn--secondary btn--block" to={`/budgets?project=${p.id}`}>Budget</Link>}

      {confirm ? (
        <div className="card confirm" role="alertdialog" aria-labelledby="confirm-title">
          <strong id="confirm-title">{CONFIRM[confirm][0]}</strong>
          <p className="muted">{CONFIRM[confirm][1]}</p>
          <div className="row">
            <button type="button" className="btn btn--secondary" onClick={() => setConfirm(null)}>Cancel</button>
            <button type="button" className={`btn ${confirm === 'complete' ? 'btn--primary' : 'btn--danger'}`} onClick={() => act(confirm)}>{CONFIRM[confirm][2]}</button>
          </div>
        </div>
      ) : (
        <div className="project-actions">
          {permissions.canManage && p.status !== 'completed' && <button type="button" className="btn btn--secondary" onClick={() => setConfirm('complete')}>Mark completed</button>}
          {permissions.canClose && <button type="button" className="btn btn--secondary" onClick={() => setConfirm('close')}>Close project</button>}
          {permissions.canDelete && <button type="button" className="btn btn--link danger-link" onClick={() => setConfirm('delete')}>Delete project</button>}
        </div>
      )}
      {permissions.canManage && !permissions.canDelete && (
        <p className="muted small">A project with ticked jobs can't be deleted. Close it instead.</p>
      )}
    </div>
  );
}
