// The quote builder (1.19): client, site and dates, then the work line by line with a live total
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { money } from '../materials/money.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { may } from '../../config/access.js';
import { address, formatDay, STATES } from '../projects/labels.js';
import { estimate } from './quoteText.js';

const FIELDS = ['clientId', 'title', 'street', 'suburb', 'state', 'postcode', 'startDate', 'targetEndDate', 'validUntil', 'notes', 'stageTemplateId', 'specTemplateId'];
const plain = (amount) => amount.replace(/\.00$/, '');

export default function QuoteForm({ quote, clients, projects, costCodes, templates, gstRate, submitLabel, onSave }) {
  const { user } = useAuth();
  const nextKey = useRef(0);
  // Each line gets its own key, so removing one never mixes up what was typed in the others
  const newLine = (l) => ({ key: nextKey.current++, description: l?.description || '', costCodeId: l?.costCodeId || '', costAmount: l ? plain(l.costAmount) : '' });
  const [form, setForm] = useState(() => ({ ...Object.fromEntries(FIELDS.map((k) => [k, quote?.[k] ?? ''])), markupPct: String(quote?.markupPct ?? 15),
    forProjectId: quote?.forProjectId || '', ownDates: Boolean(quote?.ownDates), replacesBudget: Boolean(quote?.replacesBudget) }));
  const [forProject, setForProject] = useState(Boolean(quote?.forProjectId)); // or new work
  const [lines, setLines] = useState(() => (quote ? quote.lines.map(newLine) : [newLine()]));
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  // The open projects this client follows
  const projectsOf = (clientId) => {
    const linked = clients.find((c) => c.id === clientId)?.projects ?? [];
    return projects.filter((p) => p.id === quote?.forProjectId && clientId === quote.clientId || linked.some((l) => l.id === p.id && l.access === 'active'));
  };
  const theirs = projectsOf(form.clientId);
  const project = forProject ? theirs.find((p) => p.id === form.forProjectId) : undefined;

  // The project fills in the name and the dates. A name somebody typed stays.
  const fillFrom = (p) => setForm((f) => {
    const old = projects.find((x) => x.id === f.forProjectId);
    const title = !f.title || f.title === old?.name ? p?.name ?? '' : f.title;
    const site = { street: p?.street ?? '', suburb: p?.suburb ?? '', state: p?.state ?? '', postcode: p?.postcode ?? '' };
    return { ...f, title, ...site, forProjectId: p?.id ?? '', ownDates: false, startDate: p?.startDate ?? '', targetEndDate: p?.targetEndDate ?? '' };
  });
  function chooseKind(existing, list = theirs) {
    setForProject(existing);
    if (existing) fillFrom(list.length === 1 ? list[0] : null);
    else if (form.forProjectId) fillFrom(null);
  }
  function chooseClient(e) {
    const clientId = e.target.value;
    setForm((f) => ({ ...f, clientId }));
    const list = projectsOf(clientId);
    if (list.length || forProject) chooseKind(list.length > 0, list);
  }
  const setOwnDates = (e) => setForm((f) => ({ ...f, ownDates: e.target.checked, startDate: project.startDate, targetEndDate: project.targetEndDate }));
  const dates = (
    <div className="row">
      <Field {...field('startDate')} label="Start date" type="date" />
      <Field {...field('targetEndDate')} label="Target end date" type="date" />
    </div>
  );
  const setLine = (key, change) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...change } : l)));
  const sums = estimate(lines, form.markupPct, gstRate);

  async function handleSubmit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    if (forProject && !project) return setErrors({ forProjectId: 'Choose a project, or New work' });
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
          <select {...field('clientId')} onChange={chooseClient} error={undefined} className="select select--block" aria-invalid={errors.clientId ? true : undefined}>
            <option value="">Choose…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
          </select>
          {errors.clientId ? <p className="field__error">{errors.clientId}</p> : <p className="field__hint">Not in the list? <Link to="/clients/new">Add the client</Link> first.</p>}
        </div>
        {form.clientId && (
          <fieldset className="field">
            <legend>What is this quote for?</legend>
            <div className="radio-cards">
              {[[true, 'A project they already have'], [false, 'New work']].map(([v, l]) => (
                <label key={l} className={forProject === v ? 'radio-card is-on' : 'radio-card'}>
                  <input type="radio" name="kind" checked={forProject === v} disabled={v && theirs.length === 0} onChange={() => chooseKind(v)} />
                  {l}
                </label>
              ))}
            </div>
            {theirs.length === 0
              ? <p className="field__hint">This client has no open project. Is it for one of your <Link to="/projects">projects</Link>? Add the client there first, under Details.</p>
              : !forProject && <p className="field__hint">When the client accepts, a new project is created.</p>}
          </fieldset>
        )}
        {forProject && (
          <div className="field">
            <label htmlFor="forProjectId">Project</label>
            <select id="forProjectId" className="select select--block" value={form.forProjectId} aria-invalid={errors.forProjectId ? true : undefined} onChange={(e) => fillFrom(theirs.find((p) => p.id === e.target.value))}>
              <option value="">Choose…</option>
              {theirs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {errors.forProjectId && <p className="field__error">{errors.forProjectId}</p>}
          </div>
        )}
        {project && (
          <>
            <dl className="details">
              <dt>Address</dt><dd>{address(project) || 'The project has no address yet'}</dd>
              {!form.ownDates && <><dt>Dates</dt><dd>{formatDay(project.startDate)} to {formatDay(project.targetEndDate)}</dd></>}
            </dl>
            <label className="check"><input type="checkbox" checked={form.ownDates} onChange={setOwnDates} /><span>Use other dates for this quote</span></label>
            {form.ownDates && dates}
            {form.ownDates && <p className="field__hint">If this work ends later than the project, the project&apos;s end date moves when the client accepts.</p>}
          </>
        )}
        <Field {...field('title')} label="Name of the job" hint={forProject ? 'You can change it to say what this quote is for, such as 12 Wattle St deck.' : 'For example 12 Wattle St extension. It becomes the project name.'} />
        {!forProject && (
          <>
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
            {dates}
          </>
        )}
        <Field {...field('validUntil')} label="Valid until" type="date" hint="The last day the client can accept" />
        <TemplateSelect {...field('stageTemplateId')} label={forProject ? 'Stages to add to the project' : 'Stages for the project'} templates={templates.stages} />
        <TemplateSelect {...field('specTemplateId')} label={forProject ? 'Specification to add to the project' : 'Specification for the project'} templates={templates.specs} />
        <p className="muted small">{forProject ? 'When the client accepts, these are added to the project.' : 'When the client accepts, the project is created with these.'}</p>
        {forProject && may(user, 'budgets') && (
          <fieldset className="field">
            <legend>How does it count in the project&apos;s budget?</legend>
            <div className="radio-cards">
              {[[false, 'Extra work: add it'], [true, 'Main price: replace the budget']].map(([v, l]) => (
                <label key={l} className={form.replacesBudget === v ? 'radio-card is-on' : 'radio-card'}>
                  <input type="radio" name="replacesBudget" checked={form.replacesBudget === v} onChange={() => setForm((f) => ({ ...f, replacesBudget: v }))} />
                  {l}
                </label>
              ))}
            </div>
            {errors.replacesBudget ? <p className="field__error">{errors.replacesBudget}</p>
              : <p className="field__hint">If the project has no budget yet, this quote becomes its budget. If a budget has no contract price yet, extra work adds only its costs.</p>}
          </fieldset>
        )}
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
