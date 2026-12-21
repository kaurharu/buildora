// Team (FR-PRJ-05, FR-CLI-02): who works on the project, and which client follows it
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import { TEAM_ROLES } from './labels.js';

export default function TeamTab({ data, onChange }) {
  const toast = useToast();
  const { team, permissions } = data;
  const projectId = data.project.id;
  const [pick, setPick] = useState('');

  const people = useLoad(async () => {
    if (!permissions.canManage) return [];
    const [staff, clients] = await Promise.all([api('/api/v1/users?status=active'), api('/api/v1/clients')]);
    return [
      ...staff.items.filter((u) => ['supervisor', 'employee'].includes(u.role) && u.status === 'active')
        .map((u) => ({ id: u.id, name: u.fullName, group: u.role === 'supervisor' ? 'Site Supervisors' : 'Employees' })),
      ...clients.items.filter((c) => c.status === 'active').map((c) => ({ id: c.id, name: c.fullName, group: 'Clients' })),
    ];
  }, [permissions.canManage]);

  const onTeam = new Set(team.filter((m) => m.status === 'active').map((m) => m.id));
  const choices = (people.data || []).filter((p) => !onTeam.has(p.id));
  const groups = [...new Set(choices.map((c) => c.group))];

  async function call(path, method, body) {
    try {
      onChange(await api(path, { method, body }));
      return true;
    } catch (err) {
      toast(err.message);
      return false;
    }
  }

  async function add(e) {
    e.preventDefault();
    if (pick && (await call(`/api/v1/projects/${projectId}/assignments`, 'POST', { userId: pick }))) setPick('');
  }

  return (
    <div>
      {team.length === 0 && <div className="card empty"><strong>Nobody on this project yet</strong></div>}
      <ul className="list">
        {team.map((m) => (
          <li key={m.id || m.fullName} className="list-card">
            <div className="list-card__main">
              <strong>{m.fullName}</strong>
              <span className="muted small">
                {TEAM_ROLES[m.roleOnProject]}{m.status === 'archived' ? ' · access archived' : ''}{m.phone ? ` · ${m.phone}` : ''}
              </span>
            </div>
            {permissions.canManage && m.id && (
              <button type="button" className="btn btn--link danger-link" onClick={() => call(`/api/v1/projects/${projectId}/assignments/${m.id}`, 'DELETE')} aria-label={`Take ${m.fullName} off this project`}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>

      {permissions.canManage && (
        <form className="card" onSubmit={add}>
          <h2 className="card__title">Add to this project</h2>
          <div className="inline-form">
            <select className="select" aria-label="Person to add" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">Choose a person…</option>
              {groups.map((g) => (
                <optgroup key={g} label={g}>
                  {choices.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </optgroup>
              ))}
            </select>
            <button className="btn btn--secondary" type="submit" disabled={!pick}>Add</button>
          </div>
          <p className="muted small">Site Supervisors can add stages and tick jobs. Employees see the jobs. Clients see progress only.</p>
        </form>
      )}
    </div>
  );
}
