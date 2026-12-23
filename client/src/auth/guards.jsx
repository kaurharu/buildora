// Route guards (System Design 3.2, "Routing")
import { Navigate, useLocation } from 'react-router-dom';
import { mayOpen } from '../config/access.js';
import { useAuth } from './AuthContext.jsx';
import { loginPath } from './doors.js';

export function homePathFor(user) {
  return user?.role === 'platform_admin' ? '/admin' : '/';
}

// Signed in, password changed, (optionally) one of the allowed roles, and ticked by the employer
export function RequireAuth({ roles, children }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (!user) return <Navigate to={loginPath()} replace />;
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/not-allowed" replace />;
  if (!mayOpen(user, pathname)) return <Navigate to="/not-allowed" replace state={{ notTicked: true }} />;
  return children;
}

// One address, two screens: a link such as /quotes/123 works for the client and for the business
export function ForClient({ client, others }) {
  return useAuth().user?.role === 'client' ? client : others;
}

// Login pages: an already signed-in user goes straight to their home screen.
// roles: who comes in through this page. Someone signed in with another role can still use it, because one login can have several.
export function GuestOnly({ roles, children }) {
  const { user } = useAuth();
  if (user?.mustChangePassword) return <Navigate to="/change-password" replace />;
  if (user && roles.includes(user.role)) return <Navigate to={homePathFor(user)} replace />;
  return children;
}
