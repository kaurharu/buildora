// Write an invoice (K1): project and client, the amounts, and how to pay, next to what is left of the contract
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { money } from '../materials/money.js';

const cents = (text) => Math.round(Number(String(text ?? '').replace(/[$,\s]/g, '')) * 100) || 0;
// Two weeks from today, as the date field wants it: "2027-01-05"
function inTwoWeeks() {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

export default function InvoiceEditPage() {
  const { id } = useParams();
  const { data, error } = useLoad(() => Promise.all([api('/api/v1/projects'), id ? api(`/api/v1/invoices/${id}`) : null]), [id]);
  const invoice = data?.[1]?.invoice;
  const back = id ? `/invoices/${id}` : '/invoices';
  return (
    <div className="screen narrow">
      <Link to={back} className="back-link">‹ {id ? 'Invoice' : 'Invoices'}</Link>
      <h1>{id ? 'Edit invoice' : 'New invoice'}</h1>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && (invoice && invoice.status !== 'draft'
        ? <div className="info-box">This invoice has been issued, so it can no longer be changed.</div>
        : <InvoiceForm invoice={invoice} projects={data[0].items} />)}
    </div>
  );
}

function InvoiceForm({ invoice, projects }) {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const nextKey = useRef(0);
  const newLine = (l) => ({ key: nextKey.current++, description: l?.description || '', amount: l?.amount.replace(/\.00$/, '') || '' });
  const [form, setForm] = useState({
    projectId: invoice?.projectId || projects.find((p) => p.id === search.get('project'))?.id || '', clientId: invoice?.clientId || '',
    dueOn: invoice?.dueOn || inTwoWeeks(), paymentDetails: invoice?.paymentDetails || '', notes: invoice?.notes || '',
  });
  const [lines, setLines] = useState(() => (invoice ? invoice.lines.map(newLine) : [newLine()]));
  const [about, setAbout] = useState(null); // the chosen project's clients, contract price and amount invoiced
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  const setLine = (key, change) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...change } : l)));

  useEffect(() => {
    if (!form.projectId) return undefined;
    let current = true; // an answer for a project chosen before is ignored
    setAbout(null);
    api(`/api/v1/invoices/defaults/${form.projectId}`).then((d) => {
      if (!current) return;
      setAbout(d);
      setForm((f) => ({
        ...f,
        clientId: d.clients.some((c) => c.id === f.clientId) ? f.clientId : (d.clients.length === 1 ? d.clients[0].id : ''),
        paymentDetails: f.paymentDetails || (invoice ? '' : d.paymentDetails || ''),
      }));
    }).catch((err) => current && setMessage(err.message));
    return () => { current = false; };
  }, [form.projectId, invoice]);

  const subtotal = lines.reduce((sum, l) => sum + cents(l.amount), 0);
  const gst = Math.round((subtotal * (about?.gstRate ?? 0)) / 100);
  const left = about?.contractPrice != null ? cents(about.contractPrice) - cents(about.invoiced) - subtotal : null;

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      const { invoice: saved } = await api(`/api/v1/invoices${invoice ? `/${invoice.id}` : ''}`, { method: invoice ? 'PUT' : 'POST', body: { ...form, lines: lines.map(({ key, ...l }) => l) } });
      navigate(`/invoices/${saved.id}`, { replace: true });
    } catch (err) {
      // The API names a wrong line "lines.2.amount": keep it with that line, even if another one is removed
      const fields = {};
      for (const [name, value] of Object.entries(err.fields || {})) {
        const line = /^lines\.(\d+)\.(\w+)$/.exec(name);
        fields[line ? `${lines[line[1]].key}.${line[2]}` : name] = value;
      }
      setErrors(fields);
      setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} noValidate>
      <ErrorBox title={message} />
      <section className="card">
        <Select {...field('projectId')} label="Project" options={projects.map((p) => [p.id, p.name])} />
        {about && about.clients.length === 0
          ? <p className="warn-text small">This project has no client yet. Add one on its <Link to={`/projects/${form.projectId}`}>Team tab</Link> first.</p>
          : <Select {...field('clientId')} label="Client" options={(about?.clients || []).map((c) => [c.id, c.fullName])} />}
        <Field {...field('dueOn')} label="Pay by" type="date" />
      </section>
      <section className="card">
        <h2 className="card__title">What you are billing</h2>
        <p className="muted small">Type amounts without GST. For example: Slab stage complete, 10580.</p>
        {lines.map((l, n) => (
          <fieldset key={l.key} className="quote-line">
            <legend>Line {n + 1}</legend>
            <Field id={`description-${l.key}`} label="Description" aria-label={`Description of line ${n + 1}`} value={l.description} error={errors[`${l.key}.description`]} onChange={(e) => setLine(l.key, { description: e.target.value })} />
            <Field id={`amount-${l.key}`} label="Amount" aria-label={`Amount of line ${n + 1}`} inputMode="decimal" autoComplete="off" value={l.amount} error={errors[`${l.key}.amount`]} onChange={(e) => setLine(l.key, { amount: e.target.value })} />
            {lines.length > 1 && <button type="button" className="link-button small" aria-label={`Remove line ${n + 1}`} onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))}>Remove</button>}
          </fieldset>
        ))}
        <button type="button" className="btn btn--secondary" onClick={() => setLines((all) => [...all, newLine()])}>+ Add line</button>
        <dl className="details order-sums">
          <dt>Subtotal</dt><dd>{money(subtotal / 100)}</dd>
          <dt>GST</dt><dd>{money(gst / 100)}</dd>
          <dt>Total</dt><dd>{money((subtotal + gst) / 100)}</dd>
        </dl>
        {about?.gstRate === 0 && <p className="warn-text small">No GST is added, because your business is not marked as registered for GST in My profile, Business.</p>}
        {left !== null && (left < 0
          ? <p className="warn-text small">This is {money(-left / 100)} more than the contract price of {money(about.contractPrice)}, including what you already invoiced.</p>
          : <p className="muted small">Contract price {money(about.contractPrice)}, already invoiced {money(about.invoiced)}. After this invoice {money(left / 100)} is left. All without GST.</p>)}
      </section>
      <section className="card">
        <Field {...field('paymentDetails')} label="How to pay" optional as="textarea" rows={3} maxLength={500} hint="For example your bank account name, BSB and account number. Buildora fills this in on the next invoice." />
        <Field {...field('notes')} label="Notes for the client" optional as="textarea" rows={3} maxLength={2000} />
      </section>
      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save draft'}</button>
    </form>
  );
}

function Select({ id, label, options, error, ...rest }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} {...rest} className="select select--block" aria-invalid={error ? true : undefined}>
        <option value="">Choose…</option>
        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
      {error && <p className="field__error">{error}</p>}
    </div>
  );
}
