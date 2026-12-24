// Everyone who works hours for the business, with today's pay rate (3.1, 3.3)
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import StatusChip from '../../components/StatusChip.jsx';
import { money } from '../materials/money.js';
import { workerType } from './labels.js';

export default function EmployeesPage() {
  const [q, setQ] = useState('');
  const { data, error } = useLoad(() => api('/api/v1/employees'));

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const text = q.trim().toLowerCase();
  const items = data.items.filter((e) => `${e.fullName} ${e.jobTitle || ''} ${(e.jobRoles || []).join(' ')}`.toLowerCase().includes(text));
  return (
    <div className="screen">
      <div className="screen__head">
        <h1>Employees</h1>
        <p className="muted">Workers and supervisors, and what they are paid. To add a person, use <Link to="/users">Staff</Link>.</p>
      </div>
      {data.items.length === 0 ? (
        <div className="card empty"><strong>No employees yet</strong><p className="muted">Add a worker or a Site Supervisor in Staff first.</p></div>
      ) : (
        <input className="search" type="search" placeholder="Search name, job title or role" aria-label="Search name, job title or role" value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      {data.items.length > 0 && items.length === 0 && <div className="card empty"><strong>Nobody matches</strong></div>}
      <ul className="list">
        {items.map((e) => (
          <li key={e.id}>
            <Link to={`/employees/${e.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{e.fullName}</strong>
                <span className="muted">{[workerType(e), e.jobTitle].filter(Boolean).join(' · ')}</span>
                {e.jobRoles?.length > 0 && <span className="small">{e.jobRoles.join(', ')}</span>}
                <span className="small">{e.hourlyRate ? `${money(e.hourlyRate)} an hour` : 'No pay rate yet'}</span>
              </div>
              {e.jobReady && <span className="chip">Job Ready</span>}
              {e.status !== 'active' && <StatusChip status={e.status} />}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
