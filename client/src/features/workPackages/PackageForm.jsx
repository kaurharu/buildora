// One trade on a project: who does it, what, when and for how much (CR-06)
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { money } from '../materials/money.js';

const emptyForm = { tradeId: '', who: 'later', subcontractorId: '', stageId: '', costCodeId: '', scope: '', startsOn: '', endsOn: '', agreedPrice: '', retentionPct: '5' };
const WHO = [['subcontractor', 'A subcontractor'], ['in_house', 'Our own team'], ['later', 'Decide later']];

const fromPackage = (w) => ({
  tradeId: w.trade.id, who: { in_house: 'in_house', not_assigned: 'later' }[w.status] || 'subcontractor', subcontractorId: w.subcontractor?.id || '',
  stageId: w.stage?.id || '', costCodeId: w.costCode?.id || '', scope: w.scope || '', startsOn: w.startsOn || '', endsOn: w.endsOn || '',
  agreedPrice: w.agreedPrice || '', retentionPct: String(w.retentionPct),
});

// Keeps what is already chosen in the list, even when it was archived or expired later
const withCurrent = (items, current) => (current && !items.some((i) => i.id === current.id) ? [...items, current] : items);

function Select({ id, label, optional, value, onChange, error, children }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label} {optional && <span className="muted">(optional)</span>}</label>
      <select id={id} className="select select--block" value={value} onChange={onChange} aria-invalid={error ? true : undefined}>{children}</select>
      {error && <p className="field__error">{error}</p>}
    </div>
  );
}

export default function PackageForm({ stages, workPackage: w, submitLabel, onSave }) {
  const { data, error } = useLoad(() => Promise.all([api('/api/v1/trade-categories'), api('/api/v1/subcontractors?limit=100'), api('/api/v1/cost-codes')]), []);
  const [form, setForm] = useState(() => (w ? fromPackage(w) : emptyForm));
  const [allSubs, setAllSubs] = useState(false);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const change = (k, value) => setForm((f) => ({ ...f, [k]: value }));
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => change(k, e.target.value) });

  if (error) return <p className="field__error">{error.message}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  const [trades, subs, codes] = data;
  const tradeList = withCurrent(trades.items, w?.trade);
  const tradeName = tradeList.find((t) => t.id === form.tradeId)?.name;
  const subList = withCurrent(subs.items, w?.subcontractor);
  const sameTrade = subList.filter((s) => s.trades?.includes(tradeName) || s.id === form.subcontractorId);
  const shown = allSubs || !tradeName ? subList : sameTrade;
  const bySub = form.who === 'subcontractor';
  const kept = (Number(String(form.agreedPrice).replace(/[$,\s]/g, '')) * Number(form.retentionPct)) / 100;

  async function submit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    if (bySub && !form.subcontractorId) {
      setErrors({ subcontractorId: 'Choose a subcontractor, or pick Decide later' });
      return;
    }
    setBusy(true);
    try {
      const { who, ...rest } = form;
      await onSave({ ...rest, inHouse: who === 'in_house', subcontractorId: bySub ? form.subcontractorId : '', ...(!bySub && { agreedPrice: '', retentionPct: '0' }) });
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit} noValidate>
      <ErrorBox title={message} />
      <Select {...field('tradeId')} label="Trade">
        <option value="">Choose…</option>
        {tradeList.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </Select>
      <fieldset className="field">
        <legend>Who does it?</legend>
        <div className="radio-cards">
          {WHO.map(([value, label]) => (
            <label key={value} className={form.who === value ? 'radio-card is-on' : 'radio-card'}>
              <input type="radio" name="who" value={value} checked={form.who === value} onChange={() => change('who', value)} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {bySub && (
        <>
          <Select {...field('subcontractorId')} label="Subcontractor">
            <option value="">Choose…</option>
            {shown.map((s) => <option key={s.id} value={s.id}>{s.businessName}{s.documentsOk === false && ' (documents needed)'}</option>)}
          </Select>
          {tradeName && sameTrade.length < subList.length && (
            <label className="check">
              <input type="checkbox" checked={allSubs} onChange={(e) => setAllSubs(e.target.checked)} />
              Show subcontractors of other trades too
            </label>
          )}
          {shown.length === 0 && <p className="muted small">Nobody on your list does this trade yet. <Link to="/subcontractors?tab=find">Find contractors</Link></p>}
        </>
      )}
      <Select {...field('stageId')} label="Stage" optional>
        <option value="">None</option>
        {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </Select>
      <Field {...field('scope')} label="Scope of work" optional as="textarea" rows={4} maxLength={4000} placeholder="For example Walls and ceilings, 2 coats" />
      <div className="row">
        <Field {...field('startsOn')} label="Start" type="date" />
        <Field {...field('endsOn')} label="Finish" type="date" min={form.startsOn || undefined} />
      </div>
      {bySub && (
        <div className="row">
          <Field {...field('agreedPrice')} label="Agreed price" inputMode="decimal" autoComplete="off" hint="Without GST" />
          <Field {...field('retentionPct')} label="Retention %" inputMode="decimal" autoComplete="off" hint={kept > 0 ? `You keep back ${money(kept)}` : 'The part you keep back'} />
        </div>
      )}
      <Select {...field('costCodeId')} label="Cost code" optional>
        <option value="">None</option>
        {codes.items.filter((c) => c.status === 'active' || c.id === w?.costCode?.id).map((c) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}
      </Select>
      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
    </form>
  );
}
