// One variation (1.13, D1, D3): the request and its photos, then what it costs and how many days it adds
import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { uploadVariationPhoto } from '../../api/upload.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useToast } from '../../components/Toast.jsx';
import { money } from '../materials/money.js';
import { formatDay } from '../projects/labels.js';
import { localDay } from '../quotes/quoteText.js';
import Decision, { DecisionNote } from './Decision.jsx';
import PriceForm from './PriceForm.jsx';
import { STATUS_CHIPS, daysText, statusLabel } from './variationText.js';

export default function VariationPage() {
  const { id } = useParams();
  const isClient = useAuth().user.role === 'client';
  const { data, error, setData, reload } = useLoad(() => api(`/api/v1/variations/${id}`), [id]);
  const [editing, setEditing] = useState(false);

  if (error) return <div className="screen"><Link to="/variations" className="back-link">‹ Variations</Link><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const v = data.variation;
  const canPrice = !isClient && v.canChange && ['requested', 'priced'].includes(v.status);

  return (
    <div className="screen narrow">
      <Link to="/variations" className="back-link">‹ Variations</Link>
      <div className="screen__head">
        <h1>{v.title}</h1>
        <span className={`status-chip status-chip--${STATUS_CHIPS[v.status]}`}>{statusLabel(v.status, isClient)}</span>
      </div>
      <DecisionNote variation={v} />
      <section className="card">
        <dl className="details">
          <dt>Variation</dt><dd>{v.number}</dd>
          <dt>Project</dt><dd><Link to={`/projects/${v.projectId}`}>{v.projectName}</Link></dd>
          <dt>Asked by</dt><dd>{v.createdByName}, {localDay(v.createdAt)}</dd>
        </dl>
        <p className="variation-text">{v.description}</p>
        <Photos variation={v} onChange={(variation) => setData({ variation })} />
      </section>

      {v.pricedAt && !editing && <Impact variation={v} isClient={isClient} />}
      {v.status === 'requested' && isClient && <div className="info-box">Your builder will work out what this costs and how many days it adds. You will get a notification.</div>}
      {canPrice && (editing || !v.pricedAt) && (
        <PriceForm variation={v} onCancel={v.pricedAt ? () => setEditing(false) : null} onSaved={(variation) => { setData({ variation }); setEditing(false); }} />
      )}
      {canPrice && v.pricedAt && !editing && <button type="button" className="btn btn--secondary btn--block" onClick={() => setEditing(true)}>Change the price</button>}
      {!editing && <Decision key={v.pricedAt} variation={v} isClient={isClient} onChange={(variation) => setData({ variation })} onReload={reload} />}
    </div>
  );
}

// What the change means for the client (D3), and behind it the builder's own numbers
function Impact({ variation: v, isClient }) {
  return (
    <>
      <section className="card">
        <h2 className="card__title">Cost and time</h2>
        <dl className="details">
          <dt>Price</dt><dd>{money(v.price)}</dd>
          <dt>GST</dt><dd>{money(v.gst)}</dd>
          <dt>Total</dt><dd>{money(v.total)}</dd>
          <dt>Time</dt><dd>{daysText(v.extraDays)}</dd>
          {v.extraDays > 0 && <><dt>End date</dt><dd>{v.status === 'approved' ? `Moved to ${formatDay(v.newEndDate)}` : `${formatDay(v.endDate)} would become ${formatDay(v.newEndDate)}`}</dd></>}
        </dl>
        {v.reply && <p className="variation-text">{v.reply}</p>}
      </section>
      {!isClient && (
        <section className="card">
          <h2 className="card__title">Only you see this</h2>
          <dl className="details">
            <dt>Your cost</dt><dd>{money(v.costAmount)}</dd>
            <dt>Markup</dt><dd>{v.markupPct}%</dd>
            <dt>Cost code</dt><dd>{v.costCode || 'None'}</dd>
          </dl>
        </section>
      )}
    </>
  );
}

function Photos({ variation: v, onChange }) {
  const toast = useToast();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const canAdd = v.status === 'requested' && v.canChange && v.photos.length < 10;

  async function add(e) {
    const files = [...e.target.files];
    e.target.value = '';
    setBusy(true);
    for (const file of files) {
      try {
        onChange(await uploadVariationPhoto(v.id, file));
      } catch (err) {
        toast(err.message);
      }
    }
    setBusy(false);
  }

  return (
    <>
      {v.photos.length > 0 && (
        <ul className="photo-grid variation-photos">
          {v.photos.map((p, i) => (
            <li key={p.id}>
              <a className="photo-tile" href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={`Photo ${i + 1} of the change`} loading="lazy" /></a>
            </li>
          ))}
        </ul>
      )}
      {canAdd && (
        <>
          <input ref={input} type="file" accept="image/*" multiple hidden onChange={add} data-testid="photo-input" />
          <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => input.current.click()}>{busy ? 'Uploading…' : 'Add photos'}</button>
        </>
      )}
    </>
  );
}
