// Temporary home screen after login. Each role's dashboard replaces it in the next steps.
import { useAuth } from '../auth/AuthContext.jsx';
import { countItems } from '../config/menus.js';

export const ROLE_NAMES = {
  platform_admin: 'Platform Admin',
  owner: 'Builder / Contractor Owner',
  office_admin: 'Office Admin',
  supervisor: 'Site Supervisor',
  employee: 'Employee',
  client: 'Client',
};

export function roleName(user) {
  if (user.role === 'employee') return user.employeeType === 'abn' ? 'Employee (ABN)' : 'Employee (TFN)';
  return ROLE_NAMES[user.role] || user.role;
}

export default function HomePage() {
  const { user } = useAuth();
  const firstName = (user.preferredName || user.fullName || '').split(' ')[0];
  const counts = countItems(user);
  return (
    <div className="screen">
      <h1>Welcome, {firstName}</h1>
      <div className="card">
        <p>
          <span className="muted">Signed in as</span>
          <br />
          <strong data-testid="home-role">{roleName(user)}</strong>
        </p>
        {user.tenant && (
          <p>
            <span className="muted">Business</span>
            <br />
            <strong>{user.tenant.businessName}</strong>
          </p>
        )}
        <p className="muted" data-testid="menu-counts">
          Your menu has {counts.working} working screens and {counts.preview} preview screens.
        </p>
      </div>
    </div>
  );
}
