// App bar, bottom tab bar (phones), sidebar (tablets and desktops) and menu drawer (FR-NAV-01, FR-NAV-08)
import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import BackButton from '../components/BackButton.jsx';
import BrandMark from '../components/BrandMark.jsx';
import Icon from '../components/Icon.jsx';
import LoadingScreen from '../components/LoadingScreen.jsx';
import UserAvatar from '../components/UserAvatar.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { tabsFor, exactMatch } from '../config/menus.js';
import { ROLE_NAMES } from '../pages/HomePage.jsx';
import MenuList from './MenuList.jsx';
import OfflineBar from './OfflineBar.jsx';
import { refresh as refreshPush } from '../push/push.js';

export default function AppShell() {
  const { user } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();

  useEffect(() => setDrawerOpen(false), [location.pathname]);

  // Push messages follow the business the person works in now, and a tap on one opens its screen here
  const navigate = useNavigate();
  useEffect(() => { refreshPush(); }, [user.id, user.tenant?.id, user.role]);
  useEffect(() => {
    const worker = navigator.serviceWorker;
    const open = (event) => { if (event.data?.open) navigate(event.data.open); };
    worker?.addEventListener('message', open);
    return () => worker?.removeEventListener('message', open);
  }, [navigate]);

  return (
    <div className="shell">
      <header className="app-bar shell__bar">
        <BackButton />
        <Link to={user.role === 'platform_admin' ? '/admin' : '/'} className="app-bar__home" aria-label="Home">
          <BrandMark size={32} onDark />
          <span className="app-bar__title">Buildora</span>
        </Link>
        {user.tenant && <span className="app-bar__business">{user.tenant.businessName}</span>}
        {user.tenant && (
          <>
            <Link to="/search" className="app-bar__icon" aria-label="Search"><Icon name="search" /></Link>
            <Link to="/notifications" className="app-bar__icon" aria-label="Notifications"><Icon name="bell" /></Link>
          </>
        )}
        <Link to="/profile" className="avatar" aria-label={`My profile: ${user.fullName}`}>
          <UserAvatar />
        </Link>
      </header>

      <aside className="shell__sidebar">
        <MenuList />
      </aside>

      {/* The key starts every screen fresh in the other business or role */}
      <main key={`${user.tenant?.id}:${user.role}`} className="shell__main">
        <OfflineBar />
        {/* The menu stays in place while a screen's file is downloading */}
        <Suspense fallback={<LoadingScreen />}><Outlet /></Suspense>
      </main>

      <nav className="tabbar" aria-label="Main tabs">
        {tabsFor(user).map((tab) => (
          <NavLink key={tab.path} to={tab.path} end={exactMatch(tab.path)} className={({ isActive }) => (isActive ? 'tabbar__item is-active' : 'tabbar__item')}>
            <Icon name={tab.icon || 'dot'} />
            <span>{tab.short || tab.label}</span>
          </NavLink>
        ))}
        <button type="button" className="tabbar__item" onClick={() => setDrawerOpen(true)} aria-expanded={drawerOpen}>
          <Icon name="menu" />
          <span>Menu</span>
        </button>
      </nav>

      {drawerOpen && (
        <div className="drawer" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="drawer__head">
            <BrandMark size={36} onDark />
            <div className="drawer__who">
              <strong>{user.fullName}</strong>
              <span>{ROLE_NAMES[user.role]}</span>
            </div>
            <button type="button" className="drawer__close" onClick={() => setDrawerOpen(false)} aria-label="Close menu">
              <Icon name="close" />
            </button>
          </div>
          <div className="drawer__body">
            <MenuList onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
