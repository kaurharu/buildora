// "Stages" for the employer, Admins and supervisors, client "Progress", and "Photos" and "Documents" for every role:
// go straight to the project (and tab) when there is only one
import { Navigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { useLoad } from '../hooks/useLoad.js';
import { ProjectCard } from '../features/projects/ProjectsPage.jsx';

export default function MyProjectsPage({ title, hint, tab, openOnly }) {
  const { data, error } = useLoad(() => api('/api/v1/projects'), []);
  const items = (data?.items || []).filter((p) => !openOnly || p.status !== 'closed');
  if (items.length === 1) return <Navigate to={`/projects/${items[0].id}${tab ? `?tab=${tab}` : ''}`} replace />;
  return (
    <div className="screen">
      <h1>{title}</h1>
      {error && <p className="field__error">{error.message}</p>}
      {data && items.length === 0 && <div className="card empty"><p className="muted">No projects yet.</p></div>}
      {items.length > 1 && <p className="muted">{hint}</p>}
      <ul className="list">
        {items.map((p) => <li key={p.id}><ProjectCard p={p} tab={tab} /></li>)}
      </ul>
    </div>
  );
}
