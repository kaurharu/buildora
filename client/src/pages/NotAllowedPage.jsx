// FR-NAV-07
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { homePathFor } from '../auth/guards.jsx';

export default function NotAllowedPage() {
  const { user } = useAuth();
  const notTicked = useLocation().state?.notTicked; // the role could have it, but the employer did not tick it
  return (
    <div className="screen center">
      <div className="shield" aria-hidden="true">🛡</div>
      <h1>{notTicked ? 'Not opened for you' : 'Not available for your role'}</h1>
      <p className="muted">{notTicked ? 'Your employer chooses what you can open. Ask them if you need this page.' : 'This page is for other roles in your business. Ask your business owner if you need access.'}</p>
      <Link className="btn btn--primary" to={homePathFor(user)}>
        Go to my home screen
      </Link>
    </div>
  );
}
