// Links a client to a project that exists already, from the client's own page (FR-CLI-02)
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';

export default function LinkProject({ client, onLinked }) {
  const toast = useToast();
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const projects = useLoad(() => api('/api/v1/projects'), []);

  const choices = (projects.data?.items || []).filter((p) => p.status !== 'closed' && !client.projects.some((l) => l.id === p.id));

  async function link(e) {
    e.preventDefault();
    if (!pick) return;
    setBusy(true);
    try {
      await api(`/api/v1/projects/${pick}/assignments`, { method: 'POST', body: { userId: client.id, asClient: true } });
      setPick('');
      toast('Project linked');
      await onLinked();
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (projects.error) return <p className="field__error">{projects.error.message}</p>;
  if (!projects.data) return null;
  if (choices.length === 0) return <p className="muted small">There is no other open project to link.</p>;
  return (
    <form className="inline-form" onSubmit={link}>
      <select className="select" aria-label="Project to link" value={pick} onChange={(e) => setPick(e.target.value)}>
        <option value="">Choose a project…</option>
        {choices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <button className="btn btn--secondary" type="submit" disabled={!pick || busy}>Link project</button>
    </form>
  );
}
