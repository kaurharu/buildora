// Temporary home screen after login. The role dashboards and menus replace it in the next steps.
import AppBar from '../components/AppBar.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

export const ROLE_NAMES = {
  platform_admin: 'Platform Admin',
  owner: 'Builder / Contractor Owner',
  office_admin: 'Office Admin',
  supervisor: 'Site Supervisor',
  employee: 'Employee',
  client: 'Client',
};

export default function HomePage() {
  const { user, signOut } = useAuth();
  const firstName = (user.preferredName || user.fullName || '').split(' ')[0];
  return (
    <div className="page">
      <AppBar user={user} />
      <main className="page__body narrow">
        <h1>Welcome, {firstName}</h1>
        <div className="card">
          <p>
            <span className="muted">Signed in as</span>
            <br />
            <strong data-testid="home-role">{ROLE_NAMES[user.role] || user.role}</strong>
          </p>
          {user.tenant && (
            <p>
              <span className="muted">Business</span>
              <br />
              <strong>{user.tenant.businessName}</strong>
            </p>
          )}
          <p className="muted">Your dashboard and menu arrive in the next build steps.</p>
        </div>
        <button type="button" className="btn btn--secondary btn--block" onClick={signOut}>
          Log out
        </button>
      </main>
    </div>
  );
}
