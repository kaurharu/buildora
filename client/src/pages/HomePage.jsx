// Each role's home screen (FR-DSH-01 to 04): the owner's dashboard, the supervisor's My Sites,
// the employee's My Jobs and the client's My Project
import { Link } from 'react-router-dom';
import { mayOpen } from '../config/access.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { api } from '../api/client.js';
import { useLoad } from '../hooks/useLoad.js';
import { ProjectCard } from '../features/projects/ProjectsPage.jsx';

export const ROLE_NAMES = {
  platform_admin: 'Platform Admin',
  owner: 'Builder / Contractor Owner',
  office_admin: 'Office Admin',
  supervisor: 'Site Supervisor',
  employee: 'Employee',
  client: 'Client',
};

export function roleName(user) {
  if (user.role === 'employee') return user.employeeType === 'abn' ? 'Employee (ABN)' : 'Employee (TFN)';
  return ROLE_NAMES[user.role] || user.role;
}

const TITLES = { owner: 'Active projects', office_admin: 'Active projects', supervisor: 'My Sites', employee: 'My Jobs', client: 'My Project' };
const EMPTY = {
  owner: 'No active projects yet. Create one to see its health here.',
  office_admin: 'No active projects yet. Create one to see its health here.',
  supervisor: 'You are not on any site yet. The office adds you to a project.',
  employee: 'You are not on any job yet. The office adds you to a project.',
  client: 'Your builder has not linked a project to your login yet.',
};

const QUICK = [['/projects/new', '+ New project'], ['/users/new', '+ Add staff'], ['/clients/new', '+ Add client']];

function OwnerSummary({ user, counts, total }) {
  const tiles = [
    ['red', counts.red, 'Late'],
    ['yellow', counts.yellow, 'Watch'],
    ['green', counts.green, 'On track'],
  ];
  const quick = QUICK.filter(([to]) => mayOpen(user, to));
  return (
    <>
      <div className="tiles">
        <div className="tile"><span className="tile__value">{total}</span><span className="tile__label">Active projects</span></div>
        {tiles.map(([color, n, label]) => (
          <div key={color} className={`tile tile--${color}`}><span className="tile__value">{n}</span><span className="tile__label">{label}</span></div>
        ))}
      </div>
      {quick.length > 0 && (
        <div className="quick-actions">
          {quick.map(([to, label], i) => <Link key={to} className={`btn btn--${i === 0 ? 'primary' : 'secondary'}`} to={to}>{label}</Link>)}
        </div>
      )}
    </>
  );
}

export default function HomePage() {
  const { user } = useAuth();
  const firstName = (user.preferredName || user.fullName || '').split(' ')[0];
  const { data, error, loading } = useLoad(() => api('/api/v1/dashboard'), []);
  const isAdmin = ['owner', 'office_admin'].includes(user.role);
  const seesProjects = mayOpen(user, '/projects/any');
  const nothingYet = user.role === 'office_admin' && user.permissions?.length === 0;

  const extra = (p) => {
    if (user.role === 'supervisor' || user.role === 'employee') {
      return <span className="muted small">{p.openJobs === 0 ? 'All jobs done' : `${p.openJobs} open ${p.openJobs === 1 ? 'job' : 'jobs'}`}</span>;
    }
    return null;
  };

  return (
    <div className="screen">
      <div className="screen__head">
        <h1>Welcome, {firstName}</h1>
        <p className="muted">
          <span data-testid="home-role">{roleName(user)}</span>
          {user.tenant ? ` · ${user.tenant.businessName}` : ''}
        </p>
      </div>

      {error && <p className="field__error">{error.message}</p>}
      {user.role === 'employee' && <div className="quick-actions"><Link className="btn btn--primary" to="/clock">Clock in or out</Link></div>}
      {nothingYet && (
        <div className="card empty"><strong>Your employer has not chosen your access yet</strong><p className="muted">Ask them to open your name under Users (Staff) and tick what you need.</p></div>
      )}
      {data && isAdmin && seesProjects && <OwnerSummary user={user} counts={data.counts} total={data.projects.length} />}

      {data && seesProjects && (
        <>
          <h2 className="form-section">{TITLES[user.role]}{isAdmin && data.projects.length > 1 ? ' (Late first)' : ''}</h2>
          {data.projects.length === 0 && <div className="card empty"><p className="muted">{EMPTY[user.role]}</p></div>}
          <ul className="list">
            {data.projects.map((p) => <li key={p.id}><ProjectCard p={p} extra={extra(p)} /></li>)}
          </ul>
          {data.closedProjects?.length > 0 && (
            <>
              <h2 className="form-section">Closed projects</h2>
              <ul className="list">
                {data.closedProjects.map((p) => <li key={p.id}><ProjectCard p={p} /></li>)}
              </ul>
            </>
          )}
        </>
      )}
      {loading && !data && <p className="muted">Loading…</p>}
    </div>
  );
}
