// Sign-in page of clients, at /client-login. The invitation of a client links to this page only.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AuthCard from '../components/AuthCard.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import Field from '../components/Field.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

export default function ClientLoginPage() {
  const { clientLogin } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // Someone who used Buildora before proves once that the invitation is theirs
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setCodeError(null);
    setBusy(true);
    try {
      const user = await clientLogin({ email, password, code: needsCode ? code.trim() : undefined });
      navigate(user.mustChangePassword ? '/change-password' : '/', { replace: true });
    } catch (err) {
      if (err.code === 'CLIENT_CODE_REQUIRED') setNeedsCode(true);
      else if (err.fields?.code) setCodeError(err.fields.code);
      else if (err.code === 'INVALID_CREDENTIALS') {
        setError(['Email or password is incorrect.', 'If you used Buildora before, type the password you already have.']);
        setPassword('');
      } else setError([err.message, null]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard tagline="Client portal. Follow your project.">
      <form onSubmit={handleSubmit} noValidate>
        <ErrorBox title={error?.[0]}>{error?.[1]}</ErrorBox>
        <Field id="email" label="Email" type="email" inputMode="email" autoComplete="username" value={email} readOnly={needsCode} onChange={(e) => setEmail(e.target.value)} required />
        {needsCode ? (
          <>
            <div className="info-box"><p>One more step, only this once. Type the starting password from your invitation. After this you sign in with your own password.</p></div>
            <Field id="code" label="Starting password from your invitation" value={code} error={codeError} autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={100} onChange={(e) => setCode(e.target.value)} />
          </>
        ) : (
          <PasswordInput id="password" label="Password" value={password} onChange={setPassword} autoComplete="current-password" />
        )}
        <button className="btn btn--primary btn--block" type="submit" disabled={busy || (needsCode && !code.trim())}>
          {busy ? 'Signing in…' : needsCode ? 'Continue' : 'Sign in'}
        </button>
        {needsCode && <button type="button" className="btn btn--link btn--block" onClick={() => { setNeedsCode(false); setCode(''); setPassword(''); }}>Start again</button>}
      </form>

      <p className="help">
        <strong>Forgot your password?</strong>
        <br />
        Contact your builder. They can send you a new one.
      </p>
    </AuthCard>
  );
}
