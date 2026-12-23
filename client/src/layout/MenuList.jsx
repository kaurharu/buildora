// The grouped menu, used in the phone drawer and the desktop sidebar
import { NavLink } from 'react-router-dom';
import PreviewBadge from '../components/PreviewBadge.jsx';
import { menuFor, exactMatch } from '../config/menus.js';
import { useAuth } from '../auth/AuthContext.jsx';

export default function MenuList({ onNavigate }) {
  const { user, signOut } = useAuth();
  return (
    <nav className="menu" aria-label="Main menu">
      {user.tenant && (
        <NavLink to="/working-with" onClick={onNavigate} className={({ isActive }) => (isActive ? 'workspace is-active' : 'workspace')}>
          <span>Working with</span><strong>{user.tenant.businessName}</strong>
        </NavLink>
      )}
      {menuFor(user).map((g) => (
        <div key={g.group} className="menu__group">
          <p className="menu__heading">{g.group}</p>
          <ul>
            {g.items.map((item) => (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  end={exactMatch(item.path)}
                  onClick={onNavigate}
                  className={({ isActive }) => (isActive ? 'menu__item is-active' : 'menu__item')}
                >
                  <span className="menu__label">{item.label}</span>
                  {item.status === 'P' && (
                    <>
                      <PreviewBadge small />
                      <span className="menu__stage" title={`Arrives in Stage ${item.stage}`}>S{item.stage}</span>
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="menu__group menu__group--account">
        <ul>
          <li><NavLink to="/profile" onClick={onNavigate} className="menu__item">My profile</NavLink></li>
          <li><NavLink to="/change-password" onClick={onNavigate} className="menu__item">Change password</NavLink></li>
          <li>
            <button type="button" className="menu__item menu__item--logout" onClick={signOut}>Log out</button>
          </li>
        </ul>
      </div>
    </nav>
  );
}
