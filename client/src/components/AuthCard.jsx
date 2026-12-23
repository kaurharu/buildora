// The frame of the three sign-in pages: logo, form, and who made Buildora
import BrandMark from './BrandMark.jsx';
import DesignedBy from './DesignedBy.jsx';

export default function AuthCard({ tagline, className = '', children }) {
  return (
    <main className={`auth-page ${className}`}>
      <div className="auth-card">
        <div className="brand">
          <BrandMark size={88} />
          <h1 className="brand__name">Buildora</h1>
          <p className="brand__tagline">{tagline}</p>
        </div>
        {children}
        <DesignedBy />
      </div>
    </main>
  );
}
