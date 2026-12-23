// The small arrow at the top left of every screen that opens from another one
import { useLocation, useNavigate } from 'react-router-dom';
import { homePathFor } from '../auth/guards.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import Icon from './Icon.jsx';

export default function BackButton() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const home = homePathFor(user);
  if (pathname === home) return null;
  // The browser counts our screens in idx. 0 means this one was opened from a link or a message: then back is Home.
  const back = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate(home, { replace: true }));
  return <button type="button" className="app-bar__back" aria-label="Back" onClick={back}><Icon name="back" size={20} /></button>;
}
