// Write or change an expense claim (F11): what was bought, for how much, and the receipt
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { uploadReceipt } from '../../api/upload.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { dayBox } from '../time/hours.js';
import { gstInside } from './expenseText.js';

const URL = '/api/v1/expense-claims';
const MAX_RECEIPTS = 5;

export default function ClaimFormPage() {
  const { id } = useParams();
  const { data, error } = useLoad(() => Promise.all([api(`${URL}/options`), id ? api(`${URL}/${id}`) : null]), [id]);
  const [options, saved] = data || [];
  const claim = saved?.claim;
  return (
    <div className="screen narrow">
      <Link to={id ? `/expense-claims/${id}` : '/my-expenses'} className="back-link">‹ {id ? 'Claim' : 'My Expenses'}</Link>
      <h1>{id ? 'Change claim' : 'New claim'}</h1>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && (claim && claim.status !== 'draft' ? <div className="info-box">This claim was sent to the office. Take it back to change it.</div>
        : !claim && options.projects.length === 0 ? <div className="card empty"><strong>No project yet</strong><p className="muted">You can claim once your office adds you to a project.</p></div>
          : !claim && options.categories.length === 0 ? <div className="card empty"><strong>No categories yet</strong><p className="muted">Ask your office to add expense categories first.</p></div>
            : <ClaimForm options={options} claim={claim} />)}
    </div>
  );
}

// The list to choose from, with the saved choice kept even if it was archived or closed since
const withSaved = (items, id, name) => (!id || items.some((i) => i.id === id) ? items : [...items, { id, name }]);

function ClaimForm({ options, claim }) {
  const navigate = useNavigate();
  const toast = useToast();
  const input = useRef(null);
  const projects = withSaved(options.projects, claim?.projectId, claim?.projectName);
  const categories = withSaved(options.categories, claim?.categoryId, claim?.category);
  const [form, setForm] = useState({
    projectId: claim?.projectId ?? (projects.length === 1 ? projects[0].id : ''), categoryId: claim?.categoryId ?? '', spentOn: claim?.spentOn ?? dayBox(new Date()),
    description: claim?.description ?? '', amount: claim?.amount ?? '', gstAmount: claim?.gstAmount ?? null, paymentDetails: claim?.paymentDetails ?? options.paymentDetails,
  });
  const [files, setFiles] = useState([]);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(null); // the text on the button while saving
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  const gstAmount = form.gstAmount ?? gstInside(form.amount); // our suggestion until they type their own

  function choose(e) {
    const chosen = [...e.target.files];
    e.target.value = '';
    if (files.length + chosen.length > MAX_RECEIPTS) toast(`You can add up to ${MAX_RECEIPTS} receipts`);
    setFiles([...files, ...chosen].slice(0, MAX_RECEIPTS));
  }

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    if (!claim && !files.length) { setErrors({ receipt: 'Add a photo or PDF of the receipt' }); return; }
    setBusy('Saving…');
    let saved;
    try {
      ({ claim: saved } = await api(claim ? `${URL}/${claim.id}` : URL, { method: claim ? 'PUT' : 'POST', body: { ...form, gstAmount } }));
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setMessage(err.message);
      setBusy(null);
      return;
    }
    // The draft is saved now. If something fails from here on, the worker finishes on the next screen.
    if (!claim) {
      try {
        for (const [i, file] of files.entries()) {
          setBusy(`Receipt ${i + 1} of ${files.length}…`);
          await uploadReceipt(saved.id, file);
        }
        await api(`${URL}/${saved.id}/submit`, { method: 'POST' });
        toast('Claim sent');
      } catch (err) {
        toast(`Saved, but not sent yet. ${err.message}`);
      }
    }
    navigate(`/expense-claims/${saved.id}`, { replace: true });
  }

  return (
    <form onSubmit={save} noValidate>
      <ErrorBox title={message} />
      <section className="card">
        <Select {...field('projectId')} label="Project" options={projects} />
        <Select {...field('categoryId')} label="Category" options={categories} />
        <Field {...field('spentOn')} label="Day on the receipt" type="date" />
        <Field {...field('description')} label="What did you buy?" maxLength={300} autoComplete="off" hint="For example: 2 boxes of 75 mm screws" />
        <div className="row">
          <Field {...field('amount')} label="Total you paid" inputMode="decimal" autoComplete="off" />
          <Field {...field('gstAmount')} value={gstAmount} label="GST in it" inputMode="decimal" autoComplete="off" />
        </div>
        <p className="field__hint">The GST is usually 1/11 of the total. Type 0 if the receipt shows no GST.</p>
      </section>
      {!claim && (
        <section className="card">
          <h2 className="card__title">Receipt</h2>
          <input ref={input} type="file" accept="image/*,application/pdf" multiple hidden onChange={choose} data-testid="receipt-input" />
          <ul className="sample-list">
            {files.map((f, i) => (
              <li key={i} className="sample-list__row"><span className="receipt-name">{f.name}</span>
                <button type="button" className="link-button small" disabled={Boolean(busy)} aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((x) => x !== f))}>Remove</button></li>
            ))}
          </ul>
          <button type="button" className="btn btn--secondary" disabled={Boolean(busy) || files.length >= MAX_RECEIPTS} onClick={() => input.current.click()}>Add photo or PDF</button>
          {errors.receipt && <p className="field__error">{errors.receipt}</p>}
        </section>
      )}
      <section className="card">
        <Field {...field('paymentDetails')} label="Where to send the money" as="textarea" rows={3} maxLength={500} hint="Account name, BSB and account number. Buildora fills this in next time." />
      </section>
      <button type="submit" className="btn btn--primary btn--block" disabled={Boolean(busy)}>{busy || (claim ? 'Save changes' : 'Send claim')}</button>
    </form>
  );
}

function Select({ id, label, options, error, ...rest }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} {...rest} className="select select--block" aria-invalid={error ? true : undefined}>
        <option value="">Choose…</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      {error && <p className="field__error">{error}</p>}
    </div>
  );
}
