// The round picture of the signed-in user: their own profile picture, or for an owner without one the logo of the business,
// or the initials
import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { initials } from './AppBar.jsx';

// The address works for 10 minutes, so it is asked for once per page load and per new picture
function usePicture(id, path) {
  const [picture, setPicture] = useState({ id: null, url: null });
  useEffect(() => {
    if (!id) return undefined;
    let current = true;
    api(path).then(({ url }) => current && setPicture({ id, url })).catch(() => {}); // then the initials stay
    return () => { current = false; };
  }, [id, path]);
  return id && picture.id === id ? picture.url : null;
}

export default function UserAvatar() {
  const { user } = useAuth();
  const own = usePicture(user.avatarId, '/api/v1/me/avatar');
  const logo = usePicture(!user.avatarId && user.role === 'owner' ? user.tenant?.logoId : null, '/api/v1/me/logo');
  if (own) return <img className="avatar__photo" src={own} alt="" />;
  if (logo) return <img className="avatar__logo" src={logo} alt="" />;
  return initials(user.fullName);
}
