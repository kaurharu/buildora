// Forced password change on first login (FR-AUTH-09, FR-AUTH-13). No menu on this page.
import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import AppBar from '../components/AppBar.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { homePathFor } from '../auth/guards.jsx';
import { loginPath } from '../auth/doors.js';

export const PASSWORD_RULES = [
  { label: 'At least 8 characters', test: (p) => p.length >= 8 },
  { label: 'At least one letter', test: (p) => /[A-Za-z]/.test(p) },
  { label: 'At least one number', test: (p) => /[0-9]/.test(p) },
];

export default function ChangePasswordPage() {
  const { user, changePassword, signOut } = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (!user) return <Navigate to={loginPath()} replace />;

  const forced = user.mustChangePassword;
  const rulesMet = PASSWORD_RULES.every((r) => r.test(password));
  const firstName = (user.preferredName || user.fullName || '').split(' ')[0];

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    if (!rulesMet) return setError('Your new password does not meet all the rules yet.');
    if (password !== confirm) return setError('The two passwords do not match.');
    setBusy(true);
    try {
      const fresh = await changePassword({ newPassword: password, currentPassword: forced ? undefined : current });
      navigate(homePathFor(fresh), { replace: true });
    } catch (err) {
      setError(err.fields?.newPassword || err.fields?.currentPassword || err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <AppBar title={forced ? 'Set your password' : 'Change password'} back={!forced} />
      <main className="page__body narrow">
        {forced && (
          <div className="info-box">
            <span aria-hidden="true">🔒</span>
            <p>
              Welcome, {firstName}. Choose your own password before you continue. Your starting password stops working
              after this.
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <ErrorBox title={error} />
          {!forced && (
            <PasswordInput id="current-password" label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" />
          )}
          <PasswordInput id="new-password" label="New password" value={password} onChange={setPassword} autoComplete="new-password" />

          <p className="field-label">Your password needs</p>
          <ul className="rules" data-testid="password-rules">
            {PASSWORD_RULES.map((r) => {
              const ok = r.test(password);
              return (
                <li key={r.label} className={ok ? 'rules__item is-met' : 'rules__item'}>
                  <span aria-hidden="true">{ok ? '✓' : '○'}</span> {r.label}
                  <span className="visually-hidden">{ok ? ' (done)' : ' (not yet)'}</span>
                </li>
              );
            })}
          </ul>

          <PasswordInput id="confirm-password" label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" />

          <button className="btn btn--primary btn--block" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save and continue'}
          </button>
        </form>
        {forced ? (
          <button type="button" className="btn btn--link btn--block" onClick={signOut}>
            Log out
          </button>
        ) : (
          <Link className="btn btn--link btn--block" to={homePathFor(user)}>
            Cancel
          </Link>
        )}
      </main>
    </div>
  );
}
