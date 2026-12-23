// My profile: Personal (FR-USR-08), Business (09), Licences (10) and Emergency contacts (11)
import { useOutbox } from '../offline/hooks.js';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import AddressField from '../components/AddressField.jsx';
import Field from '../components/Field.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import UserAvatar from '../components/UserAvatar.jsx';
import LogoUpload from './LogoUpload.jsx';
import PictureUpload from './PictureUpload.jsx';
import { useToast } from '../components/Toast.jsx';
import { roleName } from './HomePage.jsx';
import { BusinessTab, LicencesTab, EmergencyTab } from './ProfileTabs.jsx';

function PersonalTab() {
  const { user, updateUser, signOut } = useAuth();
  const unsent = useOutbox().length;
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    api('/api/v1/me/profile')
      .then(({ profile }) => {
        setEmail(profile.email);
        setForm({ fullName: profile.fullName, preferredName: profile.preferredName || '', phone: profile.phone || '', homeAddress: profile.homeAddress || '' });
      })
      .catch((err) => setMessage(err.message));
  }, []);

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      const { profile } = await api('/api/v1/me/profile', { method: 'PATCH', body: form });
      updateUser({ fullName: profile.fullName, preferredName: profile.preferredName });
      toast('Profile saved');
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!form) return message ? <ErrorBox title={message} /> : <p className="muted">Loading…</p>;

  return (
    <form onSubmit={save} noValidate>
      <ErrorBox title={message} />
      <Field id="fullName" label="Full name" value={form.fullName} onChange={set('fullName')} error={errors.fullName} autoComplete="name" />
      <Field id="preferredName" label="Preferred name" optional value={form.preferredName} onChange={set('preferredName')} error={errors.preferredName} hint="What people call you, like Jordy" />
      <div className="field">
        <label htmlFor="email">Login email</label>
        <input id="email" type="email" value={email} readOnly aria-describedby="email-hint" />
        <p className="field__hint" id="email-hint">This is how you sign in. To change it, ask {user.role === 'platform_admin' ? 'Buildora support' : 'your business owner'}.</p>
      </div>
      <Field id="phone" label="Mobile" optional type="tel" value={form.phone} onChange={set('phone')} error={errors.phone} autoComplete="tel" />
      <AddressField id="homeAddress" label="Home address" optional as="textarea" rows={2} value={form.homeAddress} error={errors.homeAddress}
        onText={(homeAddress) => setForm((f) => ({ ...f, homeAddress }))} onPick={(a) => setForm((f) => ({ ...f, homeAddress: a.label }))} />
      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>

      <h2 className="form-section">Sign-in</h2>
      <div className="profile-actions">
        <Link className="btn btn--secondary" to="/change-password">Change password</Link>
        {unsent > 0 && <p className="muted">{unsent === 1 ? '1 thing is' : `${unsent} things are`} not sent yet. If you log out, it stays on this device until you sign in here again.</p>}
        <button type="button" className="btn btn--danger" onClick={signOut}>Log out</button>
      </div>
    </form>
  );
}

export default function ProfilePage() {
  const { user } = useAuth();
  const [search] = useSearchParams(); // ?tab=licences opens that tab
  const tabs = [
    ['personal', 'Personal'],
    ...(user.role === 'owner' || (user.role === 'employee' && user.employeeType === 'abn') ? [['business', 'Business']] : []),
    ...(user.role === 'client' || user.role === 'platform_admin' ? [] : [['licences', 'Licences'], ['emergency', 'Emergency']]),
  ];
  const [tab, setTab] = useState(() => (tabs.some(([key]) => key === search.get('tab')) ? search.get('tab') : 'personal'));

  return (
    <div className="screen narrow">
      <div className="profile-head">
        <span className="avatar avatar--large" aria-hidden="true"><UserAvatar /></span>
        <div>
          <h1>{user.preferredName || user.fullName}</h1>
          <p className="muted">{roleName(user)}{user.tenant ? ` · ${user.tenant.businessName}` : ''}</p>
        </div>
      </div>
      <PictureUpload />
      {user.role === 'owner' && <LogoUpload />}

      {tabs.length > 1 && (
        <div className="segmented tabs" role="tablist" aria-label="Profile sections">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={`segmented__item${tab === key ? ' is-active' : ''}`} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </div>
      )}

      {tab === 'personal' && <PersonalTab />}
      {tab === 'business' && <BusinessTab />}
      {tab === 'licences' && <LicencesTab />}
      {tab === 'emergency' && <EmergencyTab />}
    </div>
  );
}
