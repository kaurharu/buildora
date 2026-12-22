// Categories (a tree) and item types (each with a unit). Every business makes its own (CT-05).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import StatusChip from '../../components/StatusChip.jsx';

const errorText = (err) => Object.values(err.fields || {})[0] || err.message;

// One row: its name, then Edit and Archive, or Restore
function Row({ item, label, indent = 0, fields, onSave, onStatus }) {
  const [draft, setDraft] = useState(null);
  const archived = item.status === 'archived';

  async function submit(e) {
    e.preventDefault();
    if (await onSave(item.id, draft)) setDraft(null);
  }

  if (draft) {
    return (
      <li className="sample-list__row">
        <form className="inline-form grow" onSubmit={submit}>
          {fields.map(([key, name]) => (
            <input key={key} aria-label={`${name} of ${item.name}`} value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
          ))}
          <button className="btn btn--primary" type="submit">Save</button>
          <button className="btn btn--link" type="button" onClick={() => setDraft(null)}>Cancel</button>
        </form>
      </li>
    );
  }
  return (
    <li className="sample-list__row" style={{ paddingLeft: Math.min(indent, 5) * 20 }}>
      <span>{label} {archived && <StatusChip status="archived" />}</span>
      <span className="row">
        {!archived && (
          <button type="button" className="filter" aria-label={`Edit ${item.name}`} onClick={() => setDraft(Object.fromEntries(fields.map(([key]) => [key, item[key]])))}>Edit</button>
        )}
        <button type="button" className="filter" aria-label={`${archived ? 'Restore' : 'Archive'} ${item.name}`} onClick={() => onStatus(item.id, archived ? 'restore' : 'archive')}>
          {archived ? 'Restore' : 'Archive'}
        </button>
      </span>
    </li>
  );
}

// Loads one list and sends its changes; the API answers each change with the fresh list
function useList(path) {
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(path), [path]);
  async function send(url, options) {
    try {
      setData(await api(url, options));
      return true;
    } catch (err) {
      toast(errorText(err));
      return false;
    }
  }
  return {
    items: data?.items,
    error,
    add: (body) => send(path, { method: 'POST', body }),
    save: (id, body) => send(`${path}/${id}`, { method: 'PUT', body }),
    status: (id, action) => send(`${path}/${id}/${action}`, { method: 'POST' }),
  };
}

function Categories() {
  const list = useList('/api/v1/material-categories');
  const [form, setForm] = useState({ name: '', parentId: '' });

  async function add(e) {
    e.preventDefault();
    if (await list.add(form)) setForm({ ...form, name: '' }); // keep the parent: people add several in a row
  }

  return (
    <section className="card">
      <h2 className="card__title">Categories</h2>
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.items?.length === 0 && <p className="muted">None yet. Start with a main one, such as Timber, then add Framing inside it.</p>}
      <ul className="sample-list">
        {list.items?.map((c) => <Row key={c.id} item={c} label={c.name} indent={c.depth} fields={[['name', 'Name']]} onSave={list.save} onStatus={list.status} />)}
      </ul>
      <form onSubmit={add}>
        <div className="field">
          <label htmlFor="category-name">New category</label>
          <input id="category-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor="category-parent">Inside</label>
          <select id="category-parent" className="select select--block" value={form.parentId} onChange={(e) => setForm({ ...form, parentId: e.target.value })}>
            <option value="">Top level</option>
            {list.items?.filter((c) => c.status === 'active').map((c) => <option key={c.id} value={c.id}>{c.path}</option>)}
          </select>
        </div>
        <button className="btn btn--secondary" type="submit">Add category</button>
      </form>
    </section>
  );
}

function ItemTypes() {
  const list = useList('/api/v1/item-types');
  const [form, setForm] = useState({ name: '', unit: '' });

  async function add(e) {
    e.preventDefault();
    if (await list.add(form)) setForm({ name: '', unit: '' });
  }

  return (
    <section className="card">
      <h2 className="card__title">Item types and units</h2>
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.items?.length === 0 && <p className="muted">None yet. For example Timber length, priced per m.</p>}
      <ul className="sample-list">
        {list.items?.map((t) => (
          <Row key={t.id} item={t} label={`${t.name} (per ${t.unit})`} fields={[['name', 'Name'], ['unit', 'Unit']]} onSave={list.save} onStatus={list.status} />
        ))}
      </ul>
      <form onSubmit={add}>
        <div className="field">
          <label htmlFor="type-name">New item type</label>
          <input id="type-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor="type-unit">Unit</label>
          <input id="type-unit" value={form.unit} placeholder="m, m², L, each, box" onChange={(e) => setForm({ ...form, unit: e.target.value })} autoComplete="off" />
        </div>
        <button className="btn btn--secondary" type="submit">Add item type</button>
      </form>
    </section>
  );
}

export default function MaterialSetupPage() {
  return (
    <div className="screen narrow">
      <Link to="/materials" className="back-link">‹ Materials</Link>
      <h1>Categories and units</h1>
      <Categories />
      <ItemTypes />
    </div>
  );
}
