// Business, trades and owner in one form, for the Platform Admin (FR-PLT-02) and for inviting a business (CT-07)
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';

export default function ContractorForm({ tradesPath, ownerHeading, mayTypePassword = false, submitLabel, busyLabel, onSave }) {
  const trades = useLoad(() => api(tradesPath));
  const [form, setForm] = useState({
    businessName: '', abn: '', ownerFullName: '', ownerEmail: '', ownerPhone: '', temporaryPassword: '',
  });
  const [tradeIds, setTradeIds] = useState([]);
  const [ownPassword, setOwnPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const toggleTrade = (id) => setTradeIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  async function handleSubmit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      await onSave({ ...form, tradeIds, temporaryPassword: ownPassword ? form.temporaryPassword : undefined });
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  const activeTrades = trades.data?.items.filter((t) => t.status !== 'archived') || [];

  return (
    <form onSubmit={handleSubmit} noValidate>
      <ErrorBox title={message} />
      <h2 className="form-section">Business</h2>
      <Field id="businessName" label="Business name" value={form.businessName} onChange={set('businessName')} error={errors.businessName} required />
      <Field id="abn" label="ABN" optional inputMode="numeric" value={form.abn} onChange={set('abn')} error={errors.abn} hint="11 digits" />

      <fieldset className="field">
        <legend>Trades</legend>
        <div className="chips-select">
          {activeTrades.map((t) => (
            <button
              key={t.id}
              type="button"
              className={tradeIds.includes(t.id) ? 'chip-toggle is-on' : 'chip-toggle'}
              aria-pressed={tradeIds.includes(t.id)}
              onClick={() => toggleTrade(t.id)}
            >
              {t.name}
            </button>
          ))}
        </div>
        {errors.tradeIds && <p className="field__error">{errors.tradeIds}</p>}
      </fieldset>

      <h2 className="form-section">{ownerHeading}</h2>
      <Field id="ownerFullName" label="Owner full name" value={form.ownerFullName} onChange={set('ownerFullName')} error={errors.ownerFullName} autoComplete="off" />
      <Field id="ownerEmail" label="Owner email" type="email" value={form.ownerEmail} onChange={set('ownerEmail')} error={errors.ownerEmail} autoComplete="off" hint="They sign in with this email" />
      <Field id="ownerPhone" label="Mobile" optional type="tel" value={form.ownerPhone} onChange={set('ownerPhone')} error={errors.ownerPhone} hint="Used by the Text message button" />

      {mayTypePassword && (
        <label className="check">
          <input type="checkbox" checked={ownPassword} onChange={(e) => setOwnPassword(e.target.checked)} />
          Type the starting password myself
        </label>
      )}
      {ownPassword ? (
        <Field id="temporaryPassword" label="Starting password" value={form.temporaryPassword} onChange={set('temporaryPassword')} error={errors.temporaryPassword} hint="At least 8 characters, with a letter and a number" autoComplete="off" />
      ) : (
        <p className="muted small">Buildora makes a secure starting password. They choose their own the first time they sign in.</p>
      )}

      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>
        {busy ? busyLabel : submitLabel}
      </button>
    </form>
  );
}
