// Platform Admin dashboard (FR-DSH-05): contractor counts by status
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useAuth } from '../../auth/AuthContext.jsx';

export default function AdminDashboard() {
  const { user } = useAuth();
  const { data, error } = useLoad(() => api('/api/v1/admin/stats'));
  const tiles = [
    ['Contractors', data?.total, ''],
    ['Active', data?.active, '?status=active'],
    ['Suspended', data?.suspended, '?status=suspended'],
    ['Pending activation', data?.pending, '?status=pending'],
  ];
  return (
    <div className="screen">
      <h1>Welcome, {user.fullName.split(' ')[0]}</h1>
      {error && <p className="field__error">{error.message}</p>}
      <div className="tiles">
        {tiles.map(([label, value, filter]) => (
          <Link key={label} to={`/admin/tenants${filter}`} className="tile">
            <span className="tile__value" data-testid={`stat-${label}`}>{value ?? '–'}</span>
            <span className="tile__label">{label}</span>
          </Link>
        ))}
      </div>
      <Link className="btn btn--primary btn--block" to="/admin/tenants/new">+ Add contractor</Link>
    </div>
  );
}
