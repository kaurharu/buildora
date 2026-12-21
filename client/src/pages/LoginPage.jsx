// Public login: Employer, Employee or Client (FR-AUTH-01, 04; UI Design login screen)
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import BrandMark from '../components/BrandMark.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

const CATEGORIES = [
  { key: 'employer', label: 'Employer', hint: 'Business owners and office admins of a contractor: builder, painter, electrician…' },
  { key: 'employee', label: 'Employee', hint: 'Site supervisors and workers, TFN or ABN.' },
  { key: 'client', label: 'Client', hint: 'Homeowners and clients following their project.' },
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
    <main className="auth-page">
      <div className="auth-card">
        <div className="brand">
          <BrandMark size={88} />
          <h1 className="brand__name">Buildora</h1>
          <p className="brand__tagline">Build better. Manage smarter.</p>
        </div>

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

          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <PasswordInput id="password" label="Password" value={password} onChange={setPassword} autoComplete="current-password" />

          <button className="btn btn--primary btn--block" type="submit" disabled={busy}>
            {busy ? 'Signing in…' : `Sign in as ${current.label.toLowerCase()}`}
          </button>
        </form>

        <p className="help">
          <strong>Forgot your password?</strong>
          <br />
          Ask the person who created your login to reset it for you.
        </p>
        <p className="footnote">No public sign-up. Your business or Buildora creates your login.</p>
      </div>
    </main>
  );
}
