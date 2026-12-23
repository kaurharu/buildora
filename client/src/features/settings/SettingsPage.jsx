// Settings of the business: trades, project colours, templates, and for the owner also roles and the plan
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import { money } from '../materials/money.js';
import { paymentText } from '../admin/planText.js';

const ROLES = [
  ['Office Admin', 'Only the menu items you tick for them. They never see the activity log or your Buildora plan, and can read pay rates but not change them.'],
  ['Site Supervisor', 'Their own projects, with the menu items you tick for them. Orders and supplier emails only on the projects where you allow it. No budgets and no pay.'],
  ['Employee', 'Their own jobs, hours, leave, pay and expenses.'],
  ['Client', 'Progress of their own project, what you share with them, quotes, variations and invoices.'],
];

function Trades({ trades, onSaved }) {
  const toast = useToast();
  const [chosen, setChosen] = useState(() => new Set(trades.filter((t) => t.chosen).map((t) => t.id)));
  const [error, setError] = useState(null);
  const toggle = (id) => setChosen((old) => {
    const next = new Set(old);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  async function save(e) {
    e.preventDefault();
    setError(null);
    try {
      onSaved(await api('/api/v1/settings/trades', { method: 'PUT', body: { tradeIds: [...chosen] } }));
      toast('Trades saved');
    } catch (err) {
      setError(err.fields?.tradeIds || err.message);
    }
  }
  return (
    <form className="card" onSubmit={save}>
      <h2 className="card__title">Trades</h2>
      <p className="muted">Other contractors find you by these.</p>
      <div className="check-grid">
        {trades.map((t) => <label key={t.id} className="check"><input type="checkbox" checked={chosen.has(t.id)} onChange={() => toggle(t.id)} /><span>{t.name}</span></label>)}
      </div>
      {error && <p className="field__error">{error}</p>}
      <button type="submit" className="btn btn--primary">Save trades</button>
    </form>
  );
}

function Health({ health, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ greenGap: String(health.greenGap), yellowGap: String(health.yellowGap) });
  const [errors, setErrors] = useState({});
  const field = (k) => ({ id: k, inputMode: 'numeric', autoComplete: 'off', value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  async function save(e) {
    e.preventDefault();
    setErrors({});
    try {
      onSaved(await api('/api/v1/settings/health', { method: 'PUT', body: form }));
      toast('Project colours saved');
    } catch (err) {
      setErrors(err.fields || { yellowGap: err.message });
    }
  }
  return (
    <form className="card" onSubmit={save} noValidate>
      <h2 className="card__title">Project colours</h2>
      <p className="muted">If a project should be 50% done and is 40% done, it is 10 points behind.</p>
      <Field {...field('greenGap')} label="On track (green) up to" hint="points behind. Buildora starts with 5." />
      <Field {...field('yellowGap')} label="Watch (yellow) up to" hint="points behind. Buildora starts with 15. More than this is Late (red)." />
      <button type="submit" className="btn btn--primary">Save colours</button>
    </form>
  );
}

function Templates({ title, url, describe, empty }) {
  const toast = useToast();
  const list = useLoad(() => api(url), [url]);
  const [asking, setAsking] = useState(null);
  async function remove(id) {
    try {
      list.setData(await api(`${url}/${id}`, { method: 'DELETE' }));
      toast('Template deleted');
    } catch (err) {
      toast(err.message);
    }
  }
  return (
    <section className="card">
      <h2 className="card__title">{title}</h2>
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.data?.items.length === 0 && <p className="muted">{empty}</p>}
      <ul className="plain-list">
        {list.data?.items.map((t) => (
          <li key={t.id} className="doc-row">
            <div className="list-card__main"><strong>{t.name}</strong><span className="muted small">{describe(t)}</span></div>
            <button type="button" className="btn btn--link danger-link" aria-label={asking === t.id ? `Yes, delete ${t.name}` : `Delete ${t.name}`} onBlur={() => setAsking(null)}
              onClick={() => (asking === t.id ? remove(t.id) : setAsking(t.id))}>{asking === t.id ? 'Yes, delete' : 'Delete'}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function SettingsPage() {
  const { user } = useAuth();
  const isOwner = user.role === 'owner';
  const { data, error, setData } = useLoad(() => api('/api/v1/settings'));
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { business: b, trades, health, plan } = data;
  return (
    <div className="screen narrow">
      <h1>Settings</h1>
      <section className="card">
        <h2 className="card__title">Business</h2>
        <p><strong>{b.businessName}</strong><br /><span className="muted">{[b.abn && `ABN ${b.abn}`, [b.suburb, b.state].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</span></p>
        {isOwner ? <Link to="/profile?tab=business">Change business details</Link> : <p className="muted small">Only the owner can change these details.</p>}
      </section>
      <Trades trades={trades} onSaved={setData} />
      <Health health={health} onSaved={setData} />
      <Templates title="Stage templates" url="/api/v1/stage-templates" describe={(t) => t.stages.map((s) => s.name).join(' → ')} empty="None yet. Open a project with stages and save them as a template there." />
      <Templates title="Specification templates" url="/api/v1/spec-templates" describe={(t) => `${t.items.length} ${t.items.length === 1 ? 'item' : 'items'}`} empty="None yet. Open the Specs of a project and save them as a template there." />
      {isOwner && (
        <section className="card">
          <h2 className="card__title">Who sees what</h2>
          <dl>{ROLES.map(([role, text]) => <div key={role}><dt><strong>{role}</strong></dt><dd className="muted dd-plain">{text}</dd></div>)}</dl>
          <Link to="/users">Staff and their roles</Link>
        </section>
      )}
      {isOwner && (
        <section className="card">
          <h2 className="card__title">Your data</h2>
          <p className="muted">Download everything your business has in Buildora: all lists for a spreadsheet, and all files.</p>
          <Link to="/settings/export">Download your data</Link>
        </section>
      )}
      {isOwner && (
        <section className="card">
          <h2 className="card__title">Your Buildora plan</h2>
          {plan ? (
            <>
              <p><strong>{plan.name}</strong>, {money(plan.monthPrice)} a month</p>
              {plan.description && <p>{plan.description}</p>}
              <p className={plan.payment === 'overdue' ? 'warn-text' : 'muted'}>{paymentText(plan).replace(/^./, (c) => c.toUpperCase())}</p>
            </>
          ) : <p className="muted">No plan is set. Buildora will contact you about it.</p>}
        </section>
      )}
    </div>
  );
}
