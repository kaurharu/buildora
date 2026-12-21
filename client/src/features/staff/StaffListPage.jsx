// Staff list with search and role and status filters (FR-USR-06)
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import StatusChip from '../../components/StatusChip.jsx';
import { staffRoleLabel, STAFF_ROLE_LABELS } from './roles.js';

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
