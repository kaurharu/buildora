// The picture of one material: add, change or remove
import { useState } from 'react';
import { api } from '../../api/client.js';
import { uploadMaterialPicture } from '../../api/upload.js';
import { useToast } from '../../components/Toast.jsx';

export default function MaterialPicture({ material, onChange }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function run(action, message) {
    setBusy(true);
    try {
      onChange(await action());
      toast(message);
    } catch (err) {
      toast(Object.values(err.fields || {})[0] || err.message);
    } finally {
      setBusy(false);
    }
  }

  function choose(e) {
    const file = e.target.files[0];
    e.target.value = ''; // so the same file can be chosen again after an error
    if (file) run(() => uploadMaterialPicture(material.id, file), 'Picture saved');
  }

  return (
    <section className="card">
      {material.pictureUrl && <img className="photo-large" src={material.pictureUrl} alt={material.name} />}
      <div className="row row--start">
        <label className={`btn btn--secondary file-button${busy ? ' is-busy' : ''}`}>
          {busy ? 'Saving…' : material.pictureUrl ? 'Change picture' : 'Add picture'}
          <input type="file" className="visually-hidden" accept="image/*" disabled={busy} onChange={choose} />
        </label>
        {material.pictureUrl && (
          <button type="button" className="btn btn--link" disabled={busy}
            onClick={() => run(() => api(`/api/v1/materials/${material.id}/picture`, { method: 'DELETE' }), 'Picture removed')}>
            Remove
          </button>
        )}
      </div>
    </section>
  );
}
