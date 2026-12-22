// Ask for a change (D1): which project, what should change, and photos that show it
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { uploadVariationPhoto } from '../../api/upload.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';

const MAX_PHOTOS = 10;

export default function NewVariationPage() {
  const isClient = useAuth().user.role === 'client';
  const { data, error } = useLoad(() => api('/api/v1/projects'), []);
  const projects = data?.items.filter((p) => p.status !== 'closed');
  return (
    <div className="screen narrow">
      <Link to="/variations" className="back-link">‹ Variations</Link>
      <h1>{isClient ? 'Ask for a change' : 'New variation'}</h1>
      {!data && !error && <p className="muted">Loading…</p>}
      {error && <p className="field__error">{error.message}</p>}
      {projects?.length === 0 && <div className="card empty"><strong>No open project</strong><p className="muted">A variation needs a project that is not closed.</p></div>}
      {projects?.length > 0 && <RequestForm projects={projects} isClient={isClient} />}
    </div>
  );
}

function RequestForm({ projects, isClient }) {
  const navigate = useNavigate();
  const toast = useToast();
  const input = useRef(null);
  const [form, setForm] = useState({ projectId: projects.length === 1 ? projects[0].id : '', title: '', description: '' });
  const [photos, setPhotos] = useState([]); // { file, preview }
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(null); // the text on the button while saving
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  // Free the previews when leaving the screen
  const shown = useRef(photos);
  shown.current = photos;
  useEffect(() => () => shown.current.forEach((p) => URL.revokeObjectURL(p.preview)), []);

  function choose(e) {
    const files = [...e.target.files];
    e.target.value = ''; // so the same photo can be chosen again
    if (photos.length + files.length > MAX_PHOTOS) toast(`You can add up to ${MAX_PHOTOS} photos`);
    setPhotos([...photos, ...files.slice(0, MAX_PHOTOS - photos.length).map((file) => ({ file, preview: URL.createObjectURL(file) }))]);
  }

  function removePhoto(photo) {
    URL.revokeObjectURL(photo.preview);
    setPhotos(photos.filter((p) => p !== photo));
  }

  async function submit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy('Sending…');
    let variation;
    try {
      ({ variation } = await api('/api/v1/variations', { method: 'POST', body: form }));
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
      setBusy(null);
      return;
    }
    // The request is saved now. A photo that fails can be added again on the next screen.
    let failed = 0;
    for (const [i, photo] of photos.entries()) {
      setBusy(`Photo ${i + 1} of ${photos.length}…`);
      try {
        await uploadVariationPhoto(variation.id, photo.file);
      } catch {
        failed += 1;
      }
    }
    toast(failed ? `${variation.number} saved, but ${failed} of ${photos.length} photos did not upload. Add them again here.` : `${variation.number} ${isClient ? 'sent to your builder' : 'saved'}`);
    navigate(`/variations/${variation.id}`, { replace: true });
  }

  return (
    <form onSubmit={submit} noValidate>
      <ErrorBox title={message} />
      <section className="card">
        <div className="field">
          <label htmlFor="projectId">Project</label>
          <select {...field('projectId')} error={undefined} className="select select--block" aria-invalid={errors.projectId ? true : undefined}>
            <option value="">Choose…</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {errors.projectId && <p className="field__error">{errors.projectId}</p>}
        </div>
        <Field {...field('title')} label="Short name" maxLength={120} hint="For example: bigger kitchen window" />
        <Field {...field('description')} label="What should change?" as="textarea" rows={5} maxLength={2000} />
        <input ref={input} type="file" accept="image/*" multiple hidden onChange={choose} data-testid="photo-input" />
        <button type="button" className="btn btn--secondary" disabled={Boolean(busy) || photos.length >= MAX_PHOTOS} onClick={() => input.current.click()}>Add photos</button>
        {photos.length > 0 && (
          <ul className="photo-grid variation-photos">
            {photos.map((p, i) => (
              <li key={p.preview}>
                <span className="photo-tile"><img src={p.preview} alt={`Chosen ${i + 1}`} /></span>
                <button type="button" className="link-button small" disabled={Boolean(busy)} aria-label={`Remove photo ${i + 1}`} onClick={() => removePhoto(p)}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <button type="submit" className="btn btn--primary btn--block" disabled={Boolean(busy)}>{busy || (isClient ? 'Send to my builder' : 'Save variation')}</button>
    </form>
  );
}
