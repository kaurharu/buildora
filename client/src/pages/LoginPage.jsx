// Sign-in page of the team: Employer, Employee or Admin (FR-AUTH-01, 04; UI Design login screen).
// Clients have their own page, /client-login.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthCard from '../components/AuthCard.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import Field from '../components/Field.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { CLIENT_LOGIN } from '../auth/doors.js';

const CATEGORIES = [
  { key: 'employer', label: 'Employer', hint: 'Owners of a contractor business: builder, painter, electrician…' },
  { key: 'employee', label: 'Employee', hint: 'Site supervisors and workers, TFN or ABN.' },
  { key: 'admin', label: 'Admin', hint: 'Office admins added by their employer.' },
];

export function loginErrorText(err) {
  if (err.code === 'INVALID_CREDENTIALS') return ['Email or password is incorrect.', 'Check them, and the option above.'];
  return [err.message, null];
}

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [category, setCategory] = useState('employer');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const current = CATEGORIES.find((c) => c.key === category);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user = await login({ email, password, category });
      navigate(user.mustChangePassword ? '/change-password' : '/', { replace: true });
    } catch (err) {
      setError(loginErrorText(err));
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard tagline="Build better. Manage smarter.">
      <form onSubmit={handleSubmit} noValidate>
        <p className="field-label" id="category-label">I am signing in as</p>
        <div className="segmented" role="radiogroup" aria-labelledby="category-label">
          {CATEGORIES.map((c) => (
            <button
              key={c.key}
              type="button"
              role="radio"
              aria-checked={category === c.key}
              className={category === c.key ? 'segmented__item is-active' : 'segmented__item'}
              onClick={() => setCategory(c.key)}
              data-testid={`category-${c.key}`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <p className="hint">{current.hint}</p>

        <ErrorBox title={error?.[0]}>{error?.[1]}</ErrorBox>
        <Field id="email" label="Email" type="email" inputMode="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <PasswordInput id="password" label="Password" value={password} onChange={setPassword} autoComplete="current-password" />

        <button className="btn btn--primary btn--block" type="submit" disabled={busy}>
          {busy ? 'Signing in…' : `Sign in as ${current.label.toLowerCase()}`}
        </button>
      </form>

      <p className="help">
        <strong>Forgot your password?</strong>
        <br />
        {category === 'employer' ? 'Contact the Buildora admin to reset it.' : 'Contact your admin to reset it.'}
      </p>
      <p className="center-text small">Are you a client? <Link to={CLIENT_LOGIN}>Open the client page</Link></p>
    </AuthCard>
  );
}
