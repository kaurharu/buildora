// Team (FR-PRJ-05, FR-CLI-02): who works on the project, and which client follows it
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import { TEAM_ROLES } from './labels.js';

export default function TeamTab({ data, onChange }) {
  const toast = useToast();
  const { user } = useAuth();
  const { team, permissions } = data;
  const projectId = data.project.id;
  const [pick, setPick] = useState('');

  const people = useLoad(async () => {
    if (!permissions.canManage) return [];
    const [staff, clients] = await Promise.all([api('/api/v1/users?status=active'), api('/api/v1/clients')]);
    return [
      ...staff.items.filter((u) => ['supervisor', 'employee'].includes(u.role) && u.status === 'active')
        .map((u) => ({ id: u.id, name: u.fullName, group: u.role === 'supervisor' ? 'Site Supervisors' : 'Employees' })),
      ...clients.items.filter((c) => c.status === 'active').map((c) => ({ id: c.id, name: c.fullName, group: 'Clients', asClient: true })),
    ];
  }, [permissions.canManage]);

  // One person can be on the team and a client: then they are here twice, so the key has both
  const keyOf = (id, asClient) => `${id}${asClient ? ':client' : ''}`;
  const onTeam = new Set(team.filter((m) => m.status === 'active').map((m) => keyOf(m.id, m.roleOnProject === 'client')));
  const choices = (people.data || []).map((p) => ({ ...p, key: keyOf(p.id, p.asClient) })).filter((p) => !onTeam.has(p.key));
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
    const person = choices.find((c) => c.key === pick);
    if (person && (await call(`/api/v1/projects/${projectId}/assignments`, 'POST', { userId: person.id, asClient: Boolean(person.asClient) }))) setPick('');
  }

  return (
    <div>
      {team.length === 0 && <div className="card empty"><strong>Nobody on this project yet</strong></div>}
      <ul className="list">
        {team.map((m) => (
          <li key={m.id ? keyOf(m.id, m.roleOnProject === 'client') : m.fullName} className="list-card">
            <div className="list-card__main">
              <strong>{m.fullName}</strong>
              <span className="muted small">
                {TEAM_ROLES[m.roleOnProject]}{m.status === 'archived' ? ' · access archived' : ''}{m.phone ? ` · ${m.phone}` : ''}
              </span>
              {user.role === 'owner' && m.roleOnProject === 'supervisor' && m.canSeeOrders !== undefined && (
                <label className="check small">
                  <input type="checkbox" checked={m.canSeeOrders} disabled={!permissions.canManage} aria-label={`${m.fullName} can see orders and supplier emails`}
                    onChange={(e) => call(`/api/v1/projects/${projectId}/assignments/${m.id}/orders`, 'PUT', { allowed: e.target.checked })} />
                  <span>Can see orders and supplier emails</span>
                </label>
              )}
            </div>
            {permissions.canManage && m.id && (
              <button type="button" className="btn btn--link danger-link" onClick={() => call(`/api/v1/projects/${projectId}/assignments/${m.id}?asClient=${m.roleOnProject === 'client'}`, 'DELETE')} aria-label={`Take ${m.fullName} off this project`}>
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
                  {choices.filter((c) => c.group === g).map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
                </optgroup>
              ))}
            </select>
            <button className="btn btn--secondary" type="submit" disabled={!pick}>Add</button>
          </div>
          <p className="muted small">Site Supervisors can add stages and tick jobs, and see orders only if the employer allows it. Employees see the jobs. Clients see progress only.</p>
        </form>
      )}
    </div>
  );
}
