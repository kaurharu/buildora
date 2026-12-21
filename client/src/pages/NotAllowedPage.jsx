// FR-NAV-07
import { Link } from 'react-router-dom';
import AppBar from '../components/AppBar.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { homePathFor } from '../auth/guards.jsx';

export default function NotAllowedPage() {
  const { user } = useAuth();
  return (
    <div className="page">
      <AppBar user={user} />
      <main className="page__body narrow center">
        <div className="shield" aria-hidden="true">🛡</div>
        <h1>Not available for your role</h1>
        <p className="muted">This page is for other roles in your business. Ask your business owner if you need access.</p>
        <Link className="btn btn--primary" to={homePathFor(user)}>
          Go to my home screen
        </Link>
      </main>
    </div>
  );
}
