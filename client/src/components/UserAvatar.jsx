// The round picture of the signed-in user: the initials, or for an owner the logo of the business
import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { initials } from './AppBar.jsx';

// The address works for 10 minutes, so it is asked for once per page load and per new logo
export function useLogo() {
  const { user } = useAuth();
  const logoId = user?.role === 'owner' ? user.tenant?.logoId ?? null : null;
  const [logo, setLogo] = useState({ id: null, url: null });
  useEffect(() => {
    if (!logoId) return undefined;
    let current = true;
    api('/api/v1/me/logo').then(({ url }) => current && setLogo({ id: logoId, url })).catch(() => {}); // then the initials stay
    return () => { current = false; };
  }, [logoId]);
  return logoId && logo.id === logoId ? logo.url : null;
}

export default function UserAvatar() {
  const { user } = useAuth();
  const url = useLogo();
  return url ? <img className="avatar__logo" src={url} alt="" /> : initials(user.fullName);
}
