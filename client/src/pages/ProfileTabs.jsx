// My profile tabs added in Stage 2 (CR-03): Business, Licences and credentials, Emergency contacts
import { useRef, useState } from 'react';
import { api } from '../api/client.js';
import { uploadLicenceFile } from '../api/upload.js';
import { useLoad } from '../hooks/useLoad.js';
import { useAuth } from '../auth/AuthContext.jsx';
import AddressField from '../components/AddressField.jsx';
import Field from '../components/Field.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import { useToast } from '../components/Toast.jsx';
import { STATES } from '../features/projects/labels.js';

// ---------- Business (FR-USR-09) ----------

export function BusinessTab() {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [appliesTo, setAppliesTo] = useState('business');
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const load = useLoad(async () => {
    const res = await api('/api/v1/me/business');
    const b = res.business;
    setAppliesTo(res.appliesTo);
    setForm({ businessName: b.businessName || '', abn: b.abn || '', acn: b.acn || '', businessAddress: b.businessAddress || '', suburb: b.suburb || '', state: b.state || '', gstRegistered: b.gstRegistered });
    return res;
  }, []);

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      const res = await api('/api/v1/me/business', { method: 'PUT', body: form });
      if (res.appliesTo === 'business' && user.tenant) updateUser({ tenant: { ...user.tenant, businessName: res.business.businessName } });
      toast('Business details saved');
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (load.error) return <ErrorBox title={load.error.message} />;
  if (!form) return <p className="muted">Loading…</p>;

  return (
    <form onSubmit={save} noValidate>
      <p className="muted">{appliesTo === 'business' ? 'These details are for your whole business and show on documents you send.' : 'Your own business details, used on the invoices you send this employer.'}</p>
      <ErrorBox title={message} />
      <Field id="businessName" label="Business name" value={form.businessName} onChange={set('businessName')} error={errors.businessName} />
      <Field id="abn" label="ABN" optional inputMode="numeric" value={form.abn} onChange={set('abn')} error={errors.abn} hint="11 digits. We check it for typos." />
      <Field id="acn" label="ACN" optional inputMode="numeric" value={form.acn} onChange={set('acn')} error={errors.acn} hint="9 digits, only for a company" />
      <AddressField id="businessAddress" label="Business address" optional as="textarea" rows={2} value={form.businessAddress} error={errors.businessAddress}
        onText={(businessAddress) => setForm((f) => ({ ...f, businessAddress }))}
        onPick={(a) => setForm((f) => ({ ...f, businessAddress: a.label, suburb: a.suburb || f.suburb, state: a.state || f.state }))} />
      {appliesTo === 'business' && (
        <>
          <Field id="suburb" label="Suburb" optional value={form.suburb} onChange={set('suburb')} error={errors.suburb} hint="Other contractors see your name, trades, suburb and state when they look for a contractor" />
          <div className="field">
            <label htmlFor="state">State <span className="muted">(optional)</span></label>
            <select id="state" className="select select--block" value={form.state} onChange={set('state')}>
              <option value="">Choose…</option>
              {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            {errors.state && <p className="field__error">{errors.state}</p>}
          </div>
        </>
      )}
      <label className="check">
        <input type="checkbox" checked={form.gstRegistered} onChange={set('gstRegistered')} />
        <span>Registered for GST</span>
      </label>
      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save business details'}</button>
    </form>
  );
}

// ---------- Licences and credentials (FR-USR-10) ----------

const LICENCE_TYPES = ['White Card', 'Builder licence', 'Trade licence', 'Public liability insurance', 'Workers compensation insurance',
  'First aid certificate', 'Working at heights', 'Forklift or plant ticket', 'Driver licence', 'Other'];
const STATUS = {
  valid: ['Valid', 'active'],
  expiring: ['Expiring soon', 'pending'],
  expired: ['Expired', 'suspended'],
  no_expiry: ['No expiry', 'archived'],
};

function statusText(l) {
  if (l.status === 'expired') return `Expired ${-l.daysLeft} ${-l.daysLeft === 1 ? 'day' : 'days'} ago`;
  if (l.status === 'expiring') return l.daysLeft === 0 ? 'Expires today' : `Expires in ${l.daysLeft} ${l.daysLeft === 1 ? 'day' : 'days'}`;
  return STATUS[l.status][0];
}

const emptyLicence = { type: LICENCE_TYPES[0], number: '', expiresOn: '', forBusiness: false };

export function LicencesTab() {
  const { user } = useAuth();
  const toast = useToast();
  const list = useLoad(() => api('/api/v1/me/licences'), []);
  const items = list.data?.items || [];
  const [form, setForm] = useState(null); // null = closed; { id? ...fields }
  const [errors, setErrors] = useState({});
  const [busyId, setBusyId] = useState(null);
  const fileRef = useRef(null);
  const [fileFor, setFileFor] = useState(null);
  const canHoldForBusiness = user.role === 'owner' || user.employeeType === 'abn';

  async function save(e) {
    e.preventDefault();
    setErrors({});
    const body = { type: form.type, number: form.number, expiresOn: form.expiresOn, forBusiness: form.forBusiness };
    try {
      const { licence } = await api(form.id ? `/api/v1/me/licences/${form.id}` : '/api/v1/me/licences', { method: form.id ? 'PUT' : 'POST', body });
      list.setData({ items: form.id ? items.map((l) => (l.id === licence.id ? licence : l)) : [...items, licence] });
      setForm(null);
      toast(form.id ? 'Saved' : `${licence.type} added`);
    } catch (err) {
      setErrors(err.fields || {});
      toast(err.message);
    }
  }

  async function remove(l) {
    try {
      await api(`/api/v1/me/licences/${l.id}`, { method: 'DELETE' });
      list.setData({ items: items.filter((x) => x.id !== l.id) });
      toast(`${l.type} deleted`);
    } catch (err) {
      toast(err.message);
    }
  }

  function pickFile(l) {
    setFileFor(l.id);
    fileRef.current.click();
  }

  async function onFile(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file || !fileFor) return;
    setBusyId(fileFor);
    try {
      const licence = await uploadLicenceFile(fileFor, file);
      list.setData({ items: items.map((l) => (l.id === licence.id ? licence : l)) });
      toast('File attached');
    } catch (err) {
      toast(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <p className="muted">Keep your tickets, licences and insurance here. Your employer sees what is due to expire, so nothing lapses on site.</p>
      <input ref={fileRef} type="file" accept="application/pdf,image/*" hidden onChange={onFile} data-testid="licence-file" />
      {list.error && <ErrorBox title={list.error.message} />}
      {list.data && items.length === 0 && !form && <div className="card empty"><strong>No licences yet</strong></div>}
      <ul className="list">
        {items.map((l) => (
          <li key={l.id} className="list-card">
            <div className="list-card__main">
              <strong>{l.type}{l.forBusiness ? ' (business)' : ''}</strong>
              <span className="muted small">{[l.number, l.expiresOn && `Expiry ${new Date(`${l.expiresOn}T00:00:00`).toLocaleDateString('en-AU')}`].filter(Boolean).join(' · ') || 'No number or expiry'}</span>
              <span><span className={`status-chip status-chip--${STATUS[l.status][1]}`}>{statusText(l)}</span></span>
              {l.file
                ? <a className="doc-link small" href={l.file.url} target="_blank" rel="noreferrer">{l.file.name}</a>
                : <span className="muted small">No file attached</span>}
              <div className="row">
                <button type="button" className="btn btn--link" disabled={busyId === l.id} onClick={() => pickFile(l)}>
                  {busyId === l.id ? 'Uploading…' : l.file ? 'Replace file' : 'Attach photo or PDF'}
                </button>
                <button type="button" className="btn btn--link" onClick={() => setForm({ id: l.id, type: l.type, number: l.number || '', expiresOn: l.expiresOn || '', forBusiness: l.forBusiness })}>Edit</button>
                <button type="button" className="btn btn--link danger-link" onClick={() => remove(l)} aria-label={`Delete ${l.type}`}>Delete</button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {form ? (
        <form className="card" onSubmit={save} noValidate>
          <h2 className="card__title">{form.id ? 'Edit licence' : 'Add a licence or ticket'}</h2>
          <div className="field">
            <label htmlFor="licence-type">Type</label>
            <select id="licence-type" className="select select--block" value={LICENCE_TYPES.includes(form.type) ? form.type : 'Other'} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              {LICENCE_TYPES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
          <Field id="licence-number" label="Number" optional value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} error={errors.number} />
          <Field id="licence-expiry" label="Expiry date" optional type="date" value={form.expiresOn} onChange={(e) => setForm({ ...form, expiresOn: e.target.value })} error={errors.expiresOn} hint="Leave empty if it never expires, like a White Card" />
          {canHoldForBusiness && !form.id && (
            <label className="check">
              <input type="checkbox" checked={form.forBusiness} onChange={(e) => setForm({ ...form, forBusiness: e.target.checked })} />
              <span>This belongs to my business (for example insurance)</span>
            </label>
          )}
          <div className="row">
            <button type="submit" className="btn btn--primary">Save</button>
            <button type="button" className="btn btn--secondary" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn btn--primary btn--block" onClick={() => setForm(emptyLicence)}>Add a licence or ticket</button>
      )}
    </div>
  );
}

// ---------- Emergency contacts (FR-USR-11) ----------

const emptyContact = { name: '', relationship: '', phone: '' };

export function EmergencyTab() {
  const toast = useToast();
  const list = useLoad(() => api('/api/v1/me/emergency-contacts'), []);
  const items = list.data?.items || [];
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save(e) {
    e.preventDefault();
    setErrors({});
    try {
      const body = { name: form.name, relationship: form.relationship, phone: form.phone };
      list.setData(await api(form.id ? `/api/v1/me/emergency-contacts/${form.id}` : '/api/v1/me/emergency-contacts', { method: form.id ? 'PUT' : 'POST', body }));
      setForm(null);
      toast('Emergency contact saved');
    } catch (err) {
      setErrors(err.fields || {});
      toast(err.message);
    }
  }

  async function remove(c) {
    try {
      list.setData(await api(`/api/v1/me/emergency-contacts/${c.id}`, { method: 'DELETE' }));
      toast('Emergency contact deleted');
    } catch (err) {
      toast(err.message);
    }
  }

  return (
    <div>
      <p className="muted">Who should we call if something happens on site? Your employer can see these.</p>
      {list.error && <ErrorBox title={list.error.message} />}
      {list.data && items.length === 0 && !form && <div className="card empty"><strong>No emergency contacts yet</strong></div>}
      <ul className="list">
        {items.map((c) => (
          <li key={c.id} className="list-card">
            <div className="list-card__main">
              <strong>{c.name}</strong>
              <span className="muted small">{c.relationship} · <a href={`tel:${c.phone.replace(/\s/g, '')}`}>{c.phone}</a></span>
            </div>
            <button type="button" className="btn btn--link" onClick={() => setForm(c)}>Edit</button>
            <button type="button" className="btn btn--link danger-link" onClick={() => remove(c)} aria-label={`Delete ${c.name}`}>Delete</button>
          </li>
        ))}
      </ul>
      {form ? (
        <form className="card" onSubmit={save} noValidate>
          <Field id="contact-name" label="Name" value={form.name} onChange={set('name')} error={errors.name} />
          <Field id="contact-relationship" label="Relationship" value={form.relationship} onChange={set('relationship')} error={errors.relationship} hint="For example Partner, Mum, Brother" />
          <Field id="contact-phone" label="Phone" type="tel" value={form.phone} onChange={set('phone')} error={errors.phone} />
          <div className="row">
            <button type="submit" className="btn btn--primary">Save</button>
            <button type="button" className="btn btn--secondary" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      ) : (
        items.length < 5 && <button type="button" className="btn btn--primary btn--block" onClick={() => setForm(emptyContact)}>Add an emergency contact</button>
      )}
    </div>
  );
}

// ---------- On a staff member's page (CR-03): the employer sees their contacts ----------

export function StaffEmergencyContacts({ userId }) {
  const [shown, setShown] = useState(false);
  const list = useLoad(() => (shown ? api(`/api/v1/users/${userId}/emergency-contacts`) : Promise.resolve(null)), [shown, userId]);
  if (!shown) {
    return <button type="button" className="btn btn--secondary btn--block" onClick={() => setShown(true)}>Show emergency contacts</button>;
  }
  const items = list.data?.items || [];
  return (
    <div className="card">
      <h2 className="card__title">Emergency contacts</h2>
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.data && items.length === 0 && <p className="muted">None added yet. Ask them to add one in My profile.</p>}
      <ul className="list">
        {items.map((c) => (
          <li key={c.id}>
            <strong>{c.name}</strong> <span className="muted">({c.relationship})</span> · <a href={`tel:${c.phone.replace(/\s/g, '')}`}>{c.phone}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}
