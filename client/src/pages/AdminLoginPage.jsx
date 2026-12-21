// Private Platform Admin login at /admin-login (FR-AUTH-15). Not linked from any page.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import BrandMark from '../components/BrandMark.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { loginErrorText } from './LoginPage.jsx';

export default function AdminLoginPage() {
  const { adminLogin } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // Ask search engines not to list this page
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await adminLogin({ email, password });
      navigate('/admin', { replace: true });
    } catch (err) {
      const [title] = loginErrorText(err);
      setError(title);
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page auth-page--admin">
      <div className="auth-card">
        <div className="brand">
          <BrandMark size={64} />
          <h1 className="brand__name">Buildora</h1>
          <p className="brand__tagline">Platform administration</p>
        </div>
        <form onSubmit={handleSubmit} noValidate>
          <ErrorBox title={error} />
          <div className="field">
            <label htmlFor="admin-email">Email</label>
            <input id="admin-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <PasswordInput id="admin-password" label="Password" value={password} onChange={setPassword} autoComplete="current-password" />
          <button className="btn btn--primary btn--block" type="submit" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </main>
  );
}
