// The details printed on every page of a brochure. Used on Marketing, and once more before each new PDF.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';

const KEYS = ['phone', 'email', 'website', 'area', 'licence', 'about'];

export default function BusinessForm({ business, submitLabel, busyLabel = 'Saving…', withAbout = false, onSaved }) {
  const { user } = useAuth();
  const [form, setForm] = useState(() => Object.fromEntries(KEYS.map((k) => [k, business[k] ?? ''])));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: `business-${k}`, value: form[k], error: error?.fields?.[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onSaved(await api('/api/v1/marketing/business', { method: 'PUT', body: form }));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="logo-line">
        {business.logoUrl ? <img src={business.logoUrl} alt={`Logo of ${business.name}`} /> : <strong>{business.name}</strong>}
        {!business.logoUrl && <p className="muted small">No logo yet, so the name is printed instead.</p>}
        {user.role === 'owner' ? <Link to="/profile">{business.logoUrl ? 'Change the logo' : 'Add a logo'}</Link> : <span className="muted small">The owner can change the logo.</span>}
      </div>
      <Field {...field('phone')} label="Phone" type="tel" />
      <Field {...field('email')} label="Email" type="email" />
      <Field {...field('website')} label="Website" optional inputMode="url" placeholder="www.mybusiness.com.au" />
      <Field {...field('area')} label="Where you work" optional placeholder="Brisbane, QLD" />
      <Field {...field('licence')} label="Licence number" optional />
      {withAbout && <Field {...field('about')} label="About your business" optional as="textarea" rows={5} maxLength={700} hint="Used on the last page of a portfolio" />}
      <ErrorBox title={error?.message} />
      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{busy ? busyLabel : submitLabel}</button>
    </form>
  );
}
