// Which documents every subcontractor must have before they get work from us (H1)
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';

const PATH = '/api/v1/subcontractors/requirements';

export default function RequirementsPage() {
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(PATH), []);
  const [busy, setBusy] = useState(false);
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;

  const toggle = (key) => setData({ items: data.items.map((i) => (i.key === key ? { ...i, required: !i.required } : i)) });
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      setData(await api(PATH, { method: 'PUT', body: { required: data.items.filter((i) => i.required).map((i) => i.key) } }));
      toast('Saved');
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <Link to="/subcontractors" className="back-link">‹ Subcontractors</Link>
      <h1>Required documents</h1>
      <p className="muted">A subcontractor needs these, and they must not be expired, before you can send them a job and before they can start it.</p>
      <form className="card" onSubmit={save}>
        {data.items.map((i) => (
          <label key={i.key} className="check">
            <input type="checkbox" checked={i.required} onChange={() => toggle(i.key)} />
            <span>{i.label}</span>
          </label>
        ))}
        <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
      <p className="muted small">Which licence a trade needs is different in each state. Buildora checks the dates only, so look at the certificate yourself.</p>
    </div>
  );
}
