// Project photos (CR-04, C6): add from the phone camera or gallery, see them as a grid,
// open one to change its caption, stage and client sharing, or delete it.
import { useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { resizePhoto, uploadProjectFile } from '../../api/upload.js';
import { add, sync } from '../../offline/outbox.js';
import { useOutbox, useSent } from '../../offline/hooks.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useToast } from '../../components/Toast.jsx';

const ADMINS = ['owner', 'office_admin'];

export default function PhotosTab({ data, stageFilter = '', onStageFilter = () => {} }) {
  const { user } = useAuth();
  const toast = useToast();
  const p = data.project;
  const isAdmin = ADMINS.includes(user.role);
  const canAdd = Boolean(data.permissions.canAddPhotos ?? (p.status !== 'closed' && user.role !== 'client'));
  const inputRef = useRef(null);
  const [stageId, setStageId] = useState(stageFilter);
  const [share, setShare] = useState(false);
  const [busy, setBusy] = useState(null); // "2 of 5"
  const [open, setOpen] = useState(null);
  const query = stageFilter ? `&stageId=${stageFilter}` : '';
  const photos = useLoad(() => api(`/api/v1/projects/${p.id}/files?kind=photo${query}`), [p.id, query]);
  const filterName = data.stages.find((s) => s.id === stageFilter)?.name;
  const items = photos.data?.items || [];
  const waiting = useOutbox().filter((i) => i.kind === 'photo' && i.data.projectId === p.id).length;
  useSent((item) => { if (item.kind === 'photo' && item.data.projectId === p.id) photos.reload(); });

  async function onFiles(e) {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    const added = [];
    let kept = 0;
    for (const [i, file] of files.entries()) {
      setBusy(`${i + 1} of ${files.length}`);
      try {
        added.push(await uploadProjectFile(p.id, file, { stageId, shareWithClient: isAdmin && share }));
      } catch (err) {
        if (err.code !== 'NETWORK_ERROR') {
          toast(err.message);
          continue;
        }
        try {
          await add({ kind: 'photo', title: `Photo for ${p.name}`, file: await resizePhoto(file), fileId: err.fileId, data: { projectId: p.id, stageId, shareWithClient: isAdmin && share } });
          kept += 1;
        } catch {
          toast('This phone has no space left to keep the photo.');
        }
      }
    }
    setBusy(null);
    if (kept) {
      toast(`${kept === 1 ? 'Photo' : `${kept} photos`} saved on this phone. Sent when you have internet.`);
      sync();
    }
    if (added.length) {
      const shown = stageFilter ? added.filter((f) => f.stageId === stageFilter) : added;
      photos.setData({ items: [...shown.reverse(), ...items] });
      toast(added.length === 1 ? 'Photo added' : `${added.length} photos added`);
    }
  }

  async function save(id, body) {
    try {
      const { file } = await api(`/api/v1/files/${id}`, { method: 'PATCH', body });
      photos.setData({ items: items.map((f) => (f.id === id ? file : f)) });
      setOpen(file);
      toast('Saved');
    } catch (err) {
      toast(err.message);
    }
  }

  async function remove(id) {
    try {
      await api(`/api/v1/files/${id}`, { method: 'DELETE' });
      photos.setData({ items: items.filter((f) => f.id !== id) });
      setOpen(null);
      toast('Photo deleted');
    } catch (err) {
      toast(err.message);
    }
  }

  if (open) {
    return <PhotoDetail key={open.id} photo={open} stages={data.stages} isAdmin={isAdmin} canEdit={p.status !== 'closed' && (isAdmin || open.uploadedBy === user.id)} onBack={() => setOpen(null)} onSave={save} onDelete={remove} />;
  }

  return (
    <div>
      {canAdd && (
        <div className="card photo-add">
          <div className="row">
            {data.stages.length > 0 && (
              <div className="field">
                <label htmlFor="photo-stage">Stage <span className="muted">(optional)</span></label>
                <select id="photo-stage" className="select select--block" value={stageId} onChange={(e) => setStageId(e.target.value)}>
                  <option value="">Whole project</option>
                  {data.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            )}
          </div>
          {isAdmin && (
            <label className="check">
              <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} />
              <span>Share with the client</span>
            </label>
          )}
          <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={onFiles} data-testid="photo-input" />
          <button type="button" className="btn btn--primary btn--block" disabled={Boolean(busy)} onClick={() => inputRef.current.click()}>
            {busy ? `Uploading ${busy}…` : 'Add photos'}
          </button>
          {waiting > 0 && <p>{waiting === 1 ? '1 photo is' : `${waiting} photos are`} waiting to be sent.</p>}
          <p className="muted small">Take a photo or choose from your gallery. Photos are made smaller before they upload, to save your data.</p>
        </div>
      )}

      {data.stages.length > 0 && (
        <div className="field photo-filter">
          <label htmlFor="photo-filter">Show photos from</label>
          <select id="photo-filter" className="select select--block" value={stageFilter} onChange={(e) => onStageFilter(e.target.value)}>
            <option value="">All stages</option>
            {data.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
      )}
      {photos.loading && !photos.data && <p className="muted">Loading photos…</p>}
      {photos.error && <div className="card empty"><strong>{photos.error.message}</strong></div>}
      {photos.data && items.length === 0 && (
        <div className="card empty">
          <strong>{filterName ? `No photos in ${filterName} yet` : 'No photos yet'}</strong>
          <p className="muted small">{user.role === 'client' ? 'Your builder will share photos of the work here.' : 'Add the site now, plans, or progress photos.'}</p>
        </div>
      )}
      <ul className="photo-grid">
        {items.map((f) => (
          <li key={f.id}>
            <button type="button" className="photo-tile" onClick={() => setOpen(f)} aria-label={`Open photo ${f.caption || f.originalName}`}>
              <img src={f.url} alt={f.caption || f.originalName} loading="lazy" />
              {(f.stageName || f.shareWithClient) && (
                <span className="photo-tile__tags">
                  {f.stageName && <span>{f.stageName}</span>}
                  {isAdmin && f.shareWithClient && <span>Client</span>}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PhotoDetail({ photo, stages, isAdmin, canEdit, onBack, onSave, onDelete }) {
  const [caption, setCaption] = useState(photo.caption || '');
  const [stageId, setStageId] = useState(photo.stageId || '');
  const [confirming, setConfirming] = useState(false);
  const when = new Date(photo.createdAt).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <div>
      <button type="button" className="btn btn--link back-link" onClick={onBack}>‹ All photos</button>
      <img className="photo-large" src={photo.url} alt={photo.caption || photo.originalName} />
      <p className="muted small">Added by {photo.uploadedByName} · {when}{photo.stageName ? ` · ${photo.stageName}` : ''}</p>
      {canEdit ? (
        <form className="card" onSubmit={(e) => { e.preventDefault(); onSave(photo.id, { caption, stageId: stageId || null }); }}>
          <div className="field">
            <label htmlFor="photo-caption">Caption</label>
            <input id="photo-caption" value={caption} maxLength={500} onChange={(e) => setCaption(e.target.value)} placeholder="For example: slab poured, north side" />
          </div>
          {stages.length > 0 && (
            <div className="field">
              <label htmlFor="photo-detail-stage">Stage</label>
              <select id="photo-detail-stage" className="select select--block" value={stageId} onChange={(e) => setStageId(e.target.value)}>
                <option value="">Whole project</option>
                {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          )}
          <button type="submit" className="btn btn--primary">Save</button>
          {isAdmin && (
            <label className="check">
              <input type="checkbox" checked={photo.shareWithClient} onChange={(e) => onSave(photo.id, { shareWithClient: e.target.checked })} />
              <span>Share with the client</span>
            </label>
          )}
          {!confirming && <button type="button" className="btn btn--link danger-link" onClick={() => setConfirming(true)}>Delete photo</button>}
          {confirming && (
            <div className="card confirm">
              <p>Delete this photo? This cannot be undone.</p>
              <div className="row">
                <button type="button" className="btn btn--danger" onClick={() => onDelete(photo.id)}>Delete</button>
                <button type="button" className="btn btn--secondary" onClick={() => setConfirming(false)}>Cancel</button>
              </div>
            </div>
          )}
        </form>
      ) : (
        photo.caption && <p>{photo.caption}</p>
      )}
    </div>
  );
}
