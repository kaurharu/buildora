// Notice board (3.17): the owner and Office Admin post notices; staff read all, clients read "everyone" ones
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';

const empty = { title: '', body: '', audience: 'staff', pinned: false };

export default function NoticesPage() {
  const toast = useToast();
  const list = useLoad(() => api('/api/v1/notices'), []);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const items = list.data?.items || [];

  async function post(e) {
    e.preventDefault();
    setErrors({});
    try {
      list.setData(await api('/api/v1/notices', { method: 'POST', body: form }));
      setForm(null);
      toast('Notice posted');
    } catch (err) {
      setErrors(err.fields || {});
      toast(err.message);
    }
  }

  async function remove(n) {
    try {
      list.setData(await api(`/api/v1/notices/${n.id}`, { method: 'DELETE' }));
      toast('Notice deleted');
    } catch (err) {
      toast(err.message);
    }
  }

  return (
    <div className="screen narrow">
      <div className="screen__head">
        <h1>Notice board</h1>
        <p className="muted">News for everyone in the business, like site closures and toolbox talks.</p>
      </div>

      {list.data?.canPost && !form && (
        <button type="button" className="btn btn--primary btn--block" onClick={() => setForm(empty)}>Post a notice</button>
      )}
      {form && (
        <form className="card" onSubmit={post} noValidate>
          <Field id="notice-title" label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} error={errors.title} />
          <Field id="notice-body" label="Notice" as="textarea" rows={4} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} error={errors.body} />
          <div className="field">
            <label htmlFor="notice-audience">Who sees it</label>
            <select id="notice-audience" className="select select--block" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}>
              <option value="staff">Staff only</option>
              <option value="everyone">Staff and clients</option>
            </select>
          </div>
          <label className="check">
            <input type="checkbox" checked={form.pinned} onChange={(e) => setForm({ ...form, pinned: e.target.checked })} />
            <span>Pin to the top</span>
          </label>
          <div className="row">
            <button type="submit" className="btn btn--primary">Post</button>
            <button type="button" className="btn btn--secondary" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      )}

      {list.error && <div className="card empty"><strong>{list.error.message}</strong></div>}
      {list.data && items.length === 0 && <div className="card empty"><strong>No notices yet</strong></div>}
      <ul className="list">
        {items.map((n) => (
          <li key={n.id} className={`card notice${n.pinned ? ' notice--pinned' : ''}`}>
            <h2 className="card__title">{n.pinned && <span aria-label="Pinned">📌 </span>}{n.title}</h2>
            <p className="notice__body">{n.body}</p>
            <p className="muted small">
              {n.authorName} · {new Date(n.createdAt).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })}
              {list.data.canPost ? ` · ${n.audience === 'everyone' ? 'Staff and clients' : 'Staff only'}` : ''}
            </p>
            {list.data.canPost && <button type="button" className="btn btn--link danger-link" onClick={() => remove(n)} aria-label={`Delete notice ${n.title}`}>Delete</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
