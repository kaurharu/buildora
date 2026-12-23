// Equipment on site (G2): what can go out today, what is out, and what came back
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import { formatDay } from '../projects/labels.js';
import { CONDITIONS } from './labels.js';

function Out({ c }) {
  const [chip, text] = c.status === 'preparing' ? ['pending', 'Not finished'] : c.overdue ? ['expired', 'Overdue'] : ['active', 'On site'];
  return (
    <Link to={`/equipment/${c.id}`} className="list-card">
      <div className="list-card__main">
        <strong>{c.assetNumber} · {c.assetName}</strong>
        <span className="muted">{c.projectName}</span>
        <span className="muted small">Back by {formatDay(c.dueBack)}</span>
      </div>
      <span className={`status-chip status-chip--${chip}`}>{text}</span>
    </Link>
  );
}

export default function EquipmentPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error } = useLoad(() => api('/api/v1/equipment'));
  const [busy, setBusy] = useState(false);
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;

  async function start({ assetId, projectId }) {
    setBusy(true);
    try {
      const { checkout } = await api('/api/v1/equipment', { method: 'POST', body: { assetId, projectId } });
      navigate(`/equipment/${checkout.id}`);
    } catch (err) {
      toast(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <h1>Equipment</h1>
      <h2>Booked for today</h2>
      {data.ready.length === 0 && <p className="muted">Nothing is waiting to go out. The office books machines for a project.</p>}
      <ul className="list">
        {data.ready.map((r) => (
          <li key={r.assetId} className="list-card">
            <div className="list-card__main">
              <strong>{r.assetNumber} · {r.assetName}</strong>
              <span className="muted">{r.projectName}</span>
              <span className="muted small">Until {formatDay(r.lastDay)}</span>
            </div>
            <button type="button" className="btn btn--primary" disabled={busy} aria-label={`Check out ${r.assetName}`} onClick={() => start(r)}>Check out</button>
          </li>
        ))}
      </ul>
      <h2>Checked out</h2>
      {data.out.length === 0 && <p className="muted">Nothing is out.</p>}
      <ul className="list">{data.out.map((c) => <li key={c.id}><Out c={c} /></li>)}</ul>
      {data.back.length > 0 && <h2>Came back</h2>}
      <ul className="list">
        {data.back.map((c) => (
          <li key={c.id}>
            <Link to={`/equipment/${c.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{c.assetNumber} · {c.assetName}</strong>
                <span className="muted">{c.projectName}</span>
                <span className="muted small">Condition: {CONDITIONS[c.inCondition]}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
