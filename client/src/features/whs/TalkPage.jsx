// One toolbox talk (I2): pass the phone around for the signatures, add a photo, then finish it
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import ReceiptGrid from '../expenses/ReceiptGrid.jsx';
import { formatDay } from '../projects/labels.js';
import SignaturePad, { Signature } from './SignaturePad.jsx';
import { momentText } from './swmsText.js';

const NOBODY = { who: '', name: '', company: '', signature: '' };

function SignForm({ url, people, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(NOBODY);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const change = (k, value) => setForm((f) => ({ ...f, [k]: value }));
  const isOther = form.who === 'other' || people.length === 0;

  async function save(e) {
    e.preventDefault();
    setMessage(null);
    const wrong = {};
    if (!isOther && !form.who) wrong.userId = 'Choose who signs';
    if (!form.signature) wrong.signature = 'Sign in the box';
    setErrors(wrong);
    if (Object.keys(wrong).length) return;
    setBusy(true);
    try {
      const res = await api(`${url}/attendees`, { method: 'POST', body: { userId: isOther ? null : form.who, name: form.name, company: form.company, signature: form.signature } });
      toast('Signed. Pass it to the next person.');
      setForm(NOBODY);
      onSaved(res);
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={save} noValidate>
      <h2 className="card__title">Add a signature</h2>
      <ErrorBox title={message} />
      {people.length > 0 && (
        <div className="field">
          <label htmlFor="who">Who signs?</label>
          <select id="who" className="select select--block" value={form.who} aria-invalid={errors.userId ? true : undefined} onChange={(e) => change('who', e.target.value)}>
            <option value="">Choose a person</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            <option value="other">Someone else</option>
          </select>
          {errors.userId && <p className="field__error">{errors.userId}</p>}
        </div>
      )}
      {isOther && (
        <>
          <Field id="name" label="Full name" maxLength={120} autoComplete="off" value={form.name} error={errors.name} onChange={(e) => change('name', e.target.value)} />
          <Field id="company" label="Business" optional maxLength={120} autoComplete="off" value={form.company} error={errors.company} onChange={(e) => change('company', e.target.value)} />
        </>
      )}
      <SignaturePad value={form.signature} error={errors.signature} onChange={(path) => change('signature', path)} />
      <button type="submit" className="btn btn--secondary btn--block" disabled={busy}>{busy ? 'Saving…' : 'Save signature'}</button>
    </form>
  );
}

export default function TalkPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const url = `/api/v1/toolbox-talks/${id}`;
  const { data, error, setData } = useLoad(() => api(url), [url]);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(null); // 'finish' or 'delete'
  if (error) return <div className="screen"><Link to="/toolbox-talks" className="back-link">‹ Toolbox talks</Link><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const t = data.talk;

  async function run(action) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
      setAsking(null);
    }
  }
  const finish = () => run(async () => { setData(await api(`${url}/finish`, { method: 'POST' })); toast('Talk finished'); });
  const remove = () => run(async () => { await api(url, { method: 'DELETE' }); toast('Talk deleted'); navigate('/toolbox-talks', { replace: true }); });

  return (
    <div className="screen narrow">
      <Link to="/toolbox-talks" className="back-link">‹ Toolbox talks</Link>
      <div className="screen__head"><h1>{t.topic}</h1><span className={`status-chip status-chip--${t.finishedAt ? 'active' : 'pending'}`}>{t.finishedAt ? 'Finished' : 'Not finished'}</span></div>
      <section className="card">
        <dl className="details">
          <dt>Project</dt><dd>{t.projectName}</dd>
          <dt>Day</dt><dd>{formatDay(t.heldOn)}</dd>
          <dt>Led by</dt><dd>{t.ledBy}</dd>
          {t.finishedAt && <><dt>Finished</dt><dd>{momentText(t.finishedAt)}</dd></>}
        </dl>
        {t.notes && <p className="pre-line">{t.notes}</p>}
        {t.canChange && t.attendees.length === 0 && <Link to={`/toolbox-talks/${id}/edit`}>Change the text</Link>}
      </section>
      <section className="card">
        <h2 className="card__title">Signed: {t.attendees.length}</h2>
        {t.attendees.length === 0 && <p className="muted">Nobody signed yet.</p>}
        <ul className="sample-list">
          {t.attendees.map((a) => (
            <li key={a.id} className="sample-list__row">
              <div><strong>{a.name}</strong>{a.company && <span className="muted small">{a.company}</span>}<span className="muted small">{momentText(a.signedAt)}</span>
                {t.canChange && <button type="button" className="link-button small" disabled={busy} aria-label={`Remove the signature of ${a.name}`} onClick={() => run(async () => setData(await api(`${url}/attendees/${a.id}`, { method: 'DELETE' })))}>Remove</button>}
              </div>
              <Signature path={a.signature} name={a.name} />
            </li>
          ))}
        </ul>
      </section>
      {t.canChange && <SignForm url={url} people={t.people} onSaved={setData} />}
      <section className="card">
        <h2 className="card__title">Photo</h2>
        <ReceiptGrid receipts={t.photos} url={url} folder="photos" noun="photo" canChange={t.canChange} busy={busy} run={run} onChange={setData} empty="Take a photo of the group." />
      </section>
      <ErrorBox title={message} />
      {t.canChange && !asking && (
        <>
          <button type="button" className="btn btn--primary btn--block" onClick={() => setAsking('finish')}>Finish the talk</button>
          <button type="button" className="btn btn--link btn--block danger-link" onClick={() => setAsking('delete')}>Delete this talk</button>
        </>
      )}
      {asking && (
        <div className="card confirm">
          <p>{asking === 'finish' ? 'Did everyone sign? After this, the talk is a safety record and nobody can change it.' : 'Delete this talk with its signatures and photos? This cannot be undone.'}</p>
          <div className="row">
            <button type="button" className="btn btn--link" onClick={() => setAsking(null)}>Go back</button>
            {asking === 'finish' ? <button type="button" className="btn btn--primary" disabled={busy} onClick={finish}>Yes, finish</button> : <button type="button" className="btn btn--danger" disabled={busy} onClick={remove}>Yes, delete</button>}
          </div>
        </div>
      )}
    </div>
  );
}
