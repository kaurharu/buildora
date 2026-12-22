// Set budget (UI Design 7.15): target, contract price, contingency, then the split by cost code
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { money } from '../materials/money.js';

// "$96,000.10" -> 9600010 whole cents, so adding many lines never drifts
const cents = (text) => Math.round(Number(String(text).replace(/[$,\s]/g, '')) * 100) || 0;
// "642000.00" -> "642000" while typing
const plain = (amount) => (amount ? amount.replace(/\.00$/, '') : '');

function BudgetForm({ project, budget, codes, variations }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({
    targetAmount: plain(budget?.targetAmount), contractPrice: plain(budget?.contractPrice), contingencyPct: String(budget?.contingencyPct ?? 5),
  });
  const [split, setSplit] = useState(() => Object.fromEntries((budget?.lines || []).map((l) => [l.costCodeId, plain(l.targetAmount)])));
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: k, value: form[k], error: errors[k], inputMode: 'decimal', autoComplete: 'off', onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  // Archived codes stay only where this budget already uses them
  const rows = codes.filter((c) => c.status === 'active' || budget?.lines.some((l) => l.costCodeId === c.id));
  const left = cents(form.targetAmount) - rows.reduce((sum, c) => sum + cents(split[c.id] ?? ''), 0);

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    const lines = rows.filter((c) => split[c.id]?.trim()).map((c) => ({ costCodeId: c.id, targetAmount: split[c.id] }));
    try {
      await api(`/api/v1/projects/${project.id}/budget`, { method: 'PUT', body: { ...form, lines } });
      toast('Budget saved');
      navigate(`/budgets?project=${project.id}`, { replace: true });
    } catch (err) {
      // The API names a wrong line "lines.2.targetAmount": show it on that cost code
      const fields = {};
      for (const [key, value] of Object.entries(err.fields || {})) {
        const line = /^lines\.(\d+)\./.exec(key);
        fields[line ? `code:${lines[line[1]].costCodeId}` : key] = value;
      }
      setErrors(fields);
      setMessage(fields.lines || err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} noValidate>
      <ErrorBox title={message} />
      {variations?.count > 0 && <div className="info-box">Type the original amounts here. Approved variations are added to them by themselves.</div>}
      <section className="card">
        <Field {...field('targetAmount')} label="Target budget" hint="What you plan to spend, without GST" />
        <Field {...field('contractPrice')} label="Contract price" optional hint="What the client pays you, without GST" />
        <Field {...field('contingencyPct')} label="Contingency %" hint="Extra kept for surprises, on top of the target" />
      </section>
      <section className="card">
        <h2 className="card__title">Split by cost code</h2>
        {rows.length === 0 && <p className="muted">You have no cost codes yet. <Link to="/cost-codes">Add them first</Link></p>}
        {rows.map((c) => (
          <div key={c.id} className="split-row">
            <label htmlFor={`code-${c.id}`}><strong>{c.code}</strong> {c.name}</label>
            <input id={`code-${c.id}`} inputMode="decimal" autoComplete="off" placeholder="0" value={split[c.id] ?? ''} aria-invalid={errors[`code:${c.id}`] ? true : undefined}
              onChange={(e) => setSplit((s) => ({ ...s, [c.id]: e.target.value }))} />
            {errors[`code:${c.id}`] && <p className="field__error">{errors[`code:${c.id}`]}</p>}
          </div>
        ))}
        {rows.length > 0 && (
          <p className="split-left" aria-live="polite">
            {left < 0 ? <strong className="field__error">{money(-left / 100)} over the target</strong> : <strong>{money(left / 100)} left to split</strong>}
          </p>
        )}
      </section>
      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save budget'}</button>
    </form>
  );
}

export default function BudgetEditPage() {
  const { id } = useParams();
  const { data, error } = useLoad(async () => {
    const [budget, codes] = await Promise.all([api(`/api/v1/projects/${id}/budget`), api('/api/v1/cost-codes')]);
    return { ...budget, codes: codes.items };
  }, [id]);

  return (
    <div className="screen narrow">
      <Link to={`/budgets?project=${id}`} className="back-link">‹ Budgets</Link>
      <h1>Set budget</h1>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && <p className="muted">{data.project.name}</p>}
      {data?.project.status === 'closed' && <div className="info-box">This project is closed and read-only.</div>}
      {data && data.project.status !== 'closed' && <BudgetForm project={data.project} budget={data.budget} codes={data.codes} variations={data.variations} />}
    </div>
  );
}
