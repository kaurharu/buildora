// Cost codes (1.11, CR-07): the headings every budget, order and invoice will share
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import StatusChip from '../../components/StatusChip.jsx';

const PATH = '/api/v1/cost-codes';
const EMPTY = { code: '', name: '' };

function CodeRow({ item, onSave, onStatus }) {
  const [draft, setDraft] = useState(null);
  const label = `${item.code} ${item.name}`;
  const archived = item.status === 'archived';

  async function submit(e) {
    e.preventDefault();
    if (await onSave(item.id, draft)) setDraft(null);
  }

  if (draft) {
    return (
      <li className="sample-list__row">
        <form className="inline-form grow code-form" onSubmit={submit}>
          <input className="code-input" aria-label={`Code of ${label}`} value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} />
          <input aria-label={`Name of ${label}`} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          <button className="btn btn--primary" type="submit">Save</button>
          <button className="btn btn--link" type="button" onClick={() => setDraft(null)}>Cancel</button>
        </form>
      </li>
    );
  }
  return (
    <li className="sample-list__row">
      <span><strong>{item.code}</strong> {item.name} {archived && <StatusChip status="archived" />}</span>
      <span className="row">
        {!archived && <button type="button" className="filter" aria-label={`Edit ${label}`} onClick={() => setDraft({ code: item.code, name: item.name })}>Edit</button>}
        <button type="button" className="filter" aria-label={`${archived ? 'Restore' : 'Archive'} ${label}`} onClick={() => onStatus(item.id, archived ? 'restore' : 'archive')}>
          {archived ? 'Restore' : 'Archive'}
        </button>
      </span>
    </li>
  );
}

export default function CostCodesPage() {
  const toast = useToast();
  const { data, error, loading, setData } = useLoad(() => api(PATH), []);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  // The API answers each change with the fresh list
  async function change(url, options) {
    setData(await api(url, options));
  }
  async function changeRow(url, options) {
    try {
      await change(url, options);
      return true;
    } catch (err) {
      toast(Object.values(err.fields || {})[0] || err.message);
      return false;
    }
  }

  async function add(e) {
    e.preventDefault();
    setErrors({});
    setBusy(true);
    try {
      await change(PATH, { method: 'POST', body: form });
      setForm(EMPTY);
    } catch (err) {
      setErrors(err.fields || { name: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function addStarter() {
    setBusy(true);
    if (await changeRow(`${PATH}/starter`, { method: 'POST' })) toast('Starter list added');
    setBusy(false);
  }

  return (
    <div className="screen narrow">
      <h1>Cost codes</h1>
      <p className="muted">The headings you split a budget into, such as 03 Frame. Every project uses the same list.</p>
      {loading && !data && <p className="muted">Loading…</p>}
      {error && <p className="field__error">{error.message}</p>}
      {data?.items.length === 0 && (
        <div className="card empty">
          <strong>No cost codes yet</strong>
          <p className="muted">Start with 14 common ones for a house and change them later, or add your own below.</p>
          <button type="button" className="btn btn--primary" disabled={busy} onClick={addStarter}>Add the starter list</button>
        </div>
      )}
      {data?.items.length > 0 && (
        <section className="card">
          <ul className="sample-list">
            {data.items.map((c) => (
              <CodeRow key={c.id} item={c} onSave={(id, body) => changeRow(`${PATH}/${id}`, { method: 'PUT', body })}
                onStatus={(id, action) => changeRow(`${PATH}/${id}/${action}`, { method: 'POST' })} />
            ))}
          </ul>
        </section>
      )}
      {data && (
        <form className="card" onSubmit={add} noValidate>
          <h2 className="card__title">New cost code</h2>
          <Field id="code" label="Code" placeholder="15" maxLength={10} autoComplete="off" value={form.code} onChange={set('code')} error={errors.code} />
          <Field id="name" label="Name" placeholder="Pool" autoComplete="off" value={form.name} onChange={set('name')} error={errors.name} />
          <button className="btn btn--secondary" type="submit" disabled={busy}>Add cost code</button>
        </form>
      )}
    </div>
  );
}
