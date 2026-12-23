// The brochure of one project (J1): choose photos, write the story, download the PDF
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, downloadFile } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import BusinessForm from './BusinessForm.jsx';

const MAX_PHOTOS = 4;

function BrochureForm({ data, url, onSaved, onChanged }) {
  const toast = useToast();
  const { brochure, photos, templates, facts } = data;
  const [form, setForm] = useState({
    title: brochure.title, story: brochure.story ?? '', features: brochure.features.join('\n'),
    photoIds: brochure.photoIds, templateId: templates.some((t) => t.id === brochure.templateId) ? brochure.templateId : templates[0]?.id ?? '', clientAgreed: brochure.clientAgreed,
  });
  const [changed, setChanged] = useState(!data.saved);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setChanged(true);
    onChanged();
  };
  const field = (k) => ({ id: k, value: form[k], error: error?.fields?.[k], onChange: (e) => set(k, e.target.value) });
  const featureError = Object.entries(error?.fields ?? {}).find(([k]) => k.startsWith('features'))?.[1];

  function togglePhoto(id) {
    if (form.photoIds.includes(id)) set('photoIds', form.photoIds.filter((p) => p !== id));
    else if (form.photoIds.length === MAX_PHOTOS) toast(`Choose ${MAX_PHOTOS} photos or fewer`);
    else set('photoIds', [...form.photoIds, id]);
  }

  async function run(action) {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  const save = (e) => {
    e.preventDefault();
    return run(async () => {
      const body = { ...form, templateId: form.templateId || null, features: form.features.split('\n').map((f) => f.trim()).filter(Boolean) };
      onSaved(await api(url, { method: 'PUT', body }));
      setChanged(false);
      toast('Saved');
    });
  };

  return (
    <form onSubmit={save} noValidate>
      <section className="card">
        <Field {...field('title')} label="Title" maxLength={60} hint="Everyone can read this. Leave out the street and the client’s name." />
        <Field {...field('story')} label="About the project" as="textarea" rows={6} maxLength={500} hint={`${form.story.length} of 500 characters. What was special? What did the client want?`} />
        <Field {...field('features')} error={featureError} label="What went into it" optional as="textarea" rows={6} hint="One point per line, up to 6" />
        {facts.length > 0 && <p className="muted small">Printed from the project: {facts.map(([label, value]) => `${label} ${value}`).join(' · ')}</p>}
      </section>

      <section className="card">
        <h2 className="card__title">Photos</h2>
        <p className="muted small">Tap 2 to {MAX_PHOTOS} photos in the order you want. Number 1 is the cover.</p>
        {error?.fields?.photoIds && <p className="field__error">{error.fields.photoIds}</p>}
        {photos.length === 0 && <p className="muted">This project has no photos yet. <Link to={`/projects/${data.project.id}`}>Open the project</Link> to add some.</p>}
        <ul className="photo-grid">
          {photos.map((f, i) => {
            const at = form.photoIds.indexOf(f.id);
            return (
              <li key={f.id}>
                <button type="button" className={`photo-tile${at >= 0 ? ' is-chosen' : ''}`} aria-pressed={at >= 0} aria-label={f.caption || `Photo ${i + 1}`} onClick={() => togglePhoto(f.id)}>
                  {f.url && <img src={f.url} alt="" loading="lazy" />}
                  {at >= 0 && <span className="photo-tile__number">{at + 1}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card">
        {templates.length > 1 && (
          <div className="field">
            <label htmlFor="templateId">Design</label>
            <select id="templateId" className="select select--block" value={form.templateId} onChange={(e) => set('templateId', e.target.value)}>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        )}
        <label className="check">
          <input type="checkbox" checked={form.clientAgreed} onChange={(e) => set('clientAgreed', e.target.checked)} />
          The client agreed that we show this project and these photos
        </label>
      </section>

      <ErrorBox title={error?.message} />
      <button type="submit" className={`btn btn--block ${changed ? 'btn--primary' : 'btn--secondary'}`} disabled={busy || !changed}>{changed ? 'Save brochure' : 'Saved'}</button>
    </form>
  );
}

// Contact details change, and a printed brochure cannot be corrected: so they are checked before every PDF
function MakePdf({ data, url, onBusiness }) {
  const toast = useToast();
  const [checking, setChecking] = useState(false);
  if (data.missing.length > 0) {
    return (
      <div className="card">
        <strong>Before you can make the PDF</strong>
        <ul>{data.missing.map((m) => <li key={m}>{m}</li>)}</ul>
      </div>
    );
  }
  if (!checking) return <button type="button" className="btn btn--primary btn--block" onClick={() => setChecking(true)}>Make the PDF</button>;
  return (
    <section className="card">
      <h2 className="card__title">Are these details still right?</h2>
      <p className="muted small">They are printed on every page.</p>
      <BusinessForm business={data.business} submitLabel="Yes, download the PDF" busyLabel="Making the PDF…"
        onSaved={async ({ business }) => {
          await downloadFile(`${url}/pdf`, `Brochure ${data.brochure.title.replace(/[\\/:*?"<>|]/g, ' ')}.pdf`);
          onBusiness(business);
          setChecking(false);
          toast('PDF downloaded');
        }} />
    </section>
  );
}

export default function BrochurePage() {
  const { projectId } = useParams();
  const url = `/api/v1/marketing/projects/${projectId}`;
  const { data, error, setData } = useLoad(() => api(url), [projectId]);
  const [changed, setChanged] = useState(false);
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  return (
    <div className="screen narrow">
      <Link to="/marketing" className="back-link">‹ Marketing</Link>
      <h1>Brochure</h1>
      <p className="muted">{data.project.name}{data.project.suburb && ` · only “${[data.project.suburb, data.project.state].filter(Boolean).join(', ')}” is printed as the place`}</p>
      <BrochureForm key={projectId} data={data} url={url} onChanged={() => setChanged(true)} onSaved={(next) => { setData(next); setChanged(false); }} />
      {data.saved && !changed && <MakePdf data={data} url={url} onBusiness={(business) => setData({ ...data, business })} />}
    </div>
  );
}
