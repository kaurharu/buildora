import { useEffect, useState } from 'react';
import BrandMark from './components/BrandMark.jsx';
import { apiGet } from './api/client.js';
import './App.css';

export default function App() {
  const [status, setStatus] = useState('checking');

  useEffect(() => {
    apiGet('/api/health')
      .then((body) => setStatus(body.database === 'ok' ? 'ok' : 'down'))
      .catch(() => setStatus('down'));
  }, []);

  return (
    <div className="welcome">
      <header className="welcome__bar">
        <BrandMark size={32} onDark />
        <span className="welcome__name">Buildora</span>
      </header>

      <main className="welcome__main">
        <BrandMark size={72} />
        <h1>Buildora</h1>
        <p className="welcome__tagline">Build better. Manage smarter.</p>

        <p className={`status status--${status}`} data-testid="api-status" role="status">
          {status === 'checking' && 'Checking the API…'}
          {status === 'ok' && '✓ API and database connected'}
          {status === 'down' && '✕ Cannot reach the API'}
        </p>
      </main>
    </div>
  );
}
