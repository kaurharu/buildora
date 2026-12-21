// Route guards (System Design 3.2, "Routing")
import { Navigate } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';

export function homePathFor(user) {
  return user?.role === 'platform_admin' ? '/admin' : '/';
}

// Signed in, password changed, and (optionally) one of the allowed roles
export function RequireAuth({ roles, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/not-allowed" replace />;
  return children;
}

// Login pages: an already signed-in user goes straight to their home screen
export function GuestOnly({ children }) {
  const { user } = useAuth();
  if (user?.mustChangePassword) return <Navigate to="/change-password" replace />;
  if (user) return <Navigate to={homePathFor(user)} replace />;
  return children;
}
