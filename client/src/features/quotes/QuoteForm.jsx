// The quote builder (1.19): client, site and dates, then the work line by line with a live total
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { money } from '../materials/money.js';
import { STATES } from '../projects/labels.js';
import { estimate } from './quoteText.js';

const FIELDS = ['clientId', 'title', 'street', 'suburb', 'state', 'postcode', 'startDate', 'targetEndDate', 'validUntil', 'notes', 'stageTemplateId', 'specTemplateId'];
const plain = (amount) => amount.replace(/\.00$/, '');

export default function QuoteForm({ quote, clients, costCodes, templates, gstRate, submitLabel, onSave }) {
  const nextKey = useRef(0);
  // Each line gets its own key, so removing one never mixes up what was typed in the others
  const newLine = (l) => ({ key: nextKey.current++, description: l?.description || '', costCodeId: l?.costCodeId || '', costAmount: l ? plain(l.costAmount) : '' });
  const [form, setForm] = useState(() => ({ ...Object.fromEntries(FIELDS.map((k) => [k, quote?.[k] ?? ''])), markupPct: String(quote?.markupPct ?? 15) }));
  const [lines, setLines] = useState(() => (quote ? quote.lines.map(newLine) : [newLine()]));
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  const setLine = (key, change) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...change } : l)));
  const sums = estimate(lines, form.markupPct, gstRate);

  async function handleSubmit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      await onSave({ ...form, lines: lines.map(({ key, ...l }) => l) });
    } catch (err) {
      // The API names a wrong line "lines.2.costAmount": keep it with that line, even if another one is removed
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
    <form onSubmit={handleSubmit} noValidate>
      <ErrorBox title={message} />
      <section className="card">
        <div className="field">
          <label htmlFor="clientId">Client</label>
          <select {...field('clientId')} error={undefined} className="select select--block" aria-invalid={errors.clientId ? true : undefined}>
            <option value="">Choose…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
          </select>
          {errors.clientId ? <p className="field__error">{errors.clientId}</p> : <p className="field__hint">Not in the list? <Link to="/clients/new">Add the client</Link> first.</p>}
        </div>
        <Field {...field('title')} label="Name of the job" hint="For example 12 Wattle St extension. It becomes the project name." />
        <Field {...field('street')} label="Street" optional />
        <Field {...field('suburb')} label="Suburb" optional />
        <div className="row">
          <div className="field">
            <label htmlFor="state">State <span className="muted">(optional)</span></label>
            <select {...field('state')} error={undefined} className="select select--block">
              <option value="">Choose…</option>
              {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <Field {...field('postcode')} label="Postcode" optional inputMode="numeric" maxLength={4} />
        </div>
        <div className="row">
          <Field {...field('startDate')} label="Start date" type="date" />
          <Field {...field('targetEndDate')} label="Target end date" type="date" />
        </div>
        <Field {...field('validUntil')} label="Valid until" type="date" hint="The last day the client can accept" />
        <TemplateSelect {...field('stageTemplateId')} label="Stages for the project" templates={templates.stages} />
        <TemplateSelect {...field('specTemplateId')} label="Specification for the project" templates={templates.specs} />
        <p className="muted small">When the client accepts, the project is created with these.</p>
      </section>

      <section className="card">
        <h2 className="card__title">The work</h2>
        <p className="muted small">Type what each part costs you, without GST. The client sees only the price, never your cost or markup.</p>
        {errors.lines && <p className="field__error">{errors.lines}</p>}
        {lines.map((l, i) => {
          const n = i + 1;
          const error = (k) => errors[`${l.key}.${k}`];
          return (
            <fieldset key={l.key} className="quote-line">
              <legend>Line {n}</legend>
              <Field id={`description-${l.key}`} label="Description" aria-label={`Description of line ${n}`} value={l.description} error={error('description')} onChange={(e) => setLine(l.key, { description: e.target.value })} />
              <div className="row">
                <div className="field">
                  <label htmlFor={`code-${l.key}`}>Cost code</label>
                  <select id={`code-${l.key}`} aria-label={`Cost code of line ${n}`} className="select select--block" value={l.costCodeId} onChange={(e) => setLine(l.key, { costCodeId: e.target.value })}>
                    <option value="">None</option>
                    {costCodes.map((c) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}
                  </select>
                  {error('costCodeId') && <p className="field__error">{error('costCodeId')}</p>}
                </div>
                <Field id={`cost-${l.key}`} label="Your cost" aria-label={`Cost of line ${n}`} inputMode="decimal" autoComplete="off" value={l.costAmount} error={error('costAmount')} onChange={(e) => setLine(l.key, { costAmount: e.target.value })} />
              </div>
              <div className="quote-line__foot">
                <span className="muted small">Price {money(sums.prices[i])}</span>
                {lines.length > 1 && <button type="button" className="link-button small" aria-label={`Remove line ${n}`} onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))}>Remove</button>}
              </div>
            </fieldset>
          );
        })}
        <button type="button" className="btn btn--secondary" onClick={() => setLines((all) => [...all, newLine()])}>+ Add line</button>
      </section>

      <section className="card">
        <Field {...field('markupPct')} label="Markup %" inputMode="decimal" autoComplete="off" hint="Added on top of every cost: your overheads and profit" />
        <dl className="details order-sums">
          <dt>Your cost</dt><dd>{money(sums.cost)}</dd>
          <dt>Markup</dt><dd>{money(sums.profit)}</dd>
          <dt>Price excl. GST</dt><dd>{money(sums.subtotal)}</dd>
          <dt>GST</dt><dd>{money(sums.gst)}</dd>
          <dt>Total for the client</dt><dd>{money(sums.total)}</dd>
        </dl>
        {gstRate === 0 && <p className="warn-text small">No GST is added, because your business is not marked as registered for GST in My profile, Business.</p>}
        <Field {...field('notes')} label="Notes for the client" optional as="textarea" rows={3} />
      </section>
      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
    </form>
  );
}

function TemplateSelect({ id, label, templates, error, ...rest }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label} <span className="muted">(optional)</span></label>
      <select id={id} {...rest} className="select select--block" aria-invalid={error ? true : undefined}>
        <option value="">I’ll add them later</option>
        {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      {error && <p className="field__error">{error}</p>}
    </div>
  );
}
