// Everybody can add a profile picture: a photo of themselves, or a company picture if they like.
// It is not the logo on the brochures; that one has its own button (LogoUpload.jsx).
import { useState } from 'react';
import { api } from '../api/client.js';
import { uploadAvatar } from '../api/upload.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useToast } from '../components/Toast.jsx';

export default function PictureUpload() {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function run(action, message) {
    setBusy(true);
    try {
      const { avatarId } = await action();
      updateUser({ avatarId });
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
    if (file) run(() => uploadAvatar(file), 'Profile picture saved');
  }

  return (
    <div className="logo-upload">
      <label className={`btn btn--secondary file-button${busy ? ' is-busy' : ''}`}>
        {busy ? 'Saving…' : user.avatarId ? 'Change profile picture' : 'Add a profile picture'}
        <input type="file" className="visually-hidden" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={choose} />
      </label>
      {user.avatarId && <button type="button" className="btn btn--link" disabled={busy} onClick={() => run(() => api('/api/v1/me/avatar', { method: 'DELETE' }), 'Profile picture removed')}>Remove picture</button>}
    </div>
  );
}
