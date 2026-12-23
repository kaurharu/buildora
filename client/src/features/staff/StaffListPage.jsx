// Staff list with search and role and status filters (FR-USR-06)
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import StatusChip from '../../components/StatusChip.jsx';
import { staffRoleLabel, STAFF_ROLE_LABELS } from './roles.js';

// People with a login of their own who did not type their code yet (FR-USR-02)
function Invited() {
  const toast = useToast();
  const { data, reload } = useLoad(() => api('/api/v1/users/invitations'), []);
  if (!data?.items.length) return null;
  async function cancel(i) {
    try {
      await api(`/api/v1/users/invitations/${i.id}`, { method: 'DELETE' });
      toast('Invitation cancelled');
    } catch (err) {
      toast(err.message);
    }
    reload();
  }
  return (
    <section className="card">
      <h2 className="card__title">Invited</h2>
      <p className="muted small">They already have a Buildora login, and join after they type their code. Add them again to get a new code.</p>
      <ul className="sample-list">
        {data.items.map((i) => (
          <li key={i.id} className="sample-list__row">
            <div><strong>{i.fullName}</strong><span className="muted small">{staffRoleLabel(i)} · {i.email}</span>{i.expired && <span className="small">The code has expired</span>}</div>
            <button type="button" className="link-button small" aria-label={`Cancel the invitation of ${i.fullName}`} onClick={() => cancel(i)}>Cancel</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function StaffListPage() {
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const { data, loading, error } = useLoad(() => {
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    if (role) p.set('role', role);
    if (status) p.set('status', status);
    return api(`/api/v1/users?${p}`);
  }, [q, role, status]);

  return (
    <div className="screen">
      <div className="screen__head screen__head--split">
        <h1>Staff</h1>
        <Link className="btn btn--primary" to="/users/new">+ Add staff</Link>
      </div>
      <input className="search" type="search" placeholder="Search name or email" aria-label="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="filters">
        <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)} className="select">
          <option value="">All roles</option>
          {Object.entries(STAFF_ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="select">
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="deactivated">Deactivated</option>
        </select>
      </div>
      <Invited />
      {error && <p className="field__error">{error.message}</p>}
      {!loading && data?.items.length === 0 && (
        <div className="card empty"><strong>No staff found</strong><p className="muted">Add your team so they can sign in.</p></div>
      )}
      <ul className="list">
        {data?.items.map((u) => (
          <li key={u.id}>
            <Link to={`/users/${u.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{u.fullName}</strong>
                <span className="muted">{staffRoleLabel(u)} · {u.email}</span>
                {u.awaitingFirstLogin && u.status === 'active' && <span className="muted small">Has not signed in yet</span>}
              </div>
              <StatusChip status={u.status} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
