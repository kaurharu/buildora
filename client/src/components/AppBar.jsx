import BackButton from './BackButton.jsx';
import BrandMark from './BrandMark.jsx';

export function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

export default function AppBar({ title = 'Buildora', user, back }) {
  return (
    <header className="app-bar">
      {back && <BackButton />}
      <BrandMark size={32} onDark />
      <span className="app-bar__title">{title}</span>
      {user && (
        <span className="avatar" aria-label={`Signed in as ${user.fullName}`}>
          {initials(user.fullName)}
        </span>
      )}
    </header>
  );
}
