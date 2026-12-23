// The owner adds the logo of the business where the initials are
import { useState } from 'react';
import { api } from '../api/client.js';
import { uploadLogo } from '../api/upload.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useToast } from '../components/Toast.jsx';

export default function LogoUpload() {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const hasLogo = Boolean(user.tenant.logoId);

  async function run(action, message) {
    setBusy(true);
    try {
      const { logoId } = await action();
      updateUser({ tenant: { ...user.tenant, logoId } });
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
    if (file) run(() => uploadLogo(file), 'Logo saved');
  }

  return (
    <div className="logo-upload">
      <label className={`btn btn--secondary file-button${busy ? ' is-busy' : ''}`}>
        {busy ? 'Saving…' : hasLogo ? 'Change logo' : 'Add your business logo'}
        <input type="file" className="visually-hidden" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={choose} />
      </label>
      {hasLogo && <button type="button" className="btn btn--link" disabled={busy} onClick={() => run(() => api('/api/v1/me/logo', { method: 'DELETE' }), 'Logo removed')}>Remove logo</button>}
      <p className="field__hint">PNG or JPEG, best with a white or clear background. It is printed on your brochures.</p>
    </div>
  );
}
