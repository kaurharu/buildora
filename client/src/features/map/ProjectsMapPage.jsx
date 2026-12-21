// Project map (feature 1.1 map view): projects on a map, nearest to you first. Tap one to open it.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { HealthChip } from '../projects/HealthBar.jsx';
import MapView from './MapView.jsx';
import { distanceKm, formatKm, getMyLocation, hasLocation } from './geo.js';

export default function ProjectsMapPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data, error } = useLoad(() => api('/api/v1/projects'), []);
  const [me, setMe] = useState(null);
  const [locError, setLocError] = useState(null);
  const [finding, setFinding] = useState(true);

  async function locate() {
    setFinding(true);
    setLocError(null);
    try {
      setMe(await getMyLocation());
    } catch (err) {
      setLocError(err.message);
    } finally {
      setFinding(false);
    }
  }

  useEffect(() => {
    locate();
  }, []);

  const open = (data?.items || []).filter((p) => p.status !== 'closed' || user.role === 'client');
  const placed = useMemo(() => {
    const list = open.filter(hasLocation).map((p) => ({ ...p, km: me ? distanceKm(me, { lat: p.latitude, lng: p.longitude }) : null }));
    return me ? list.sort((a, b) => a.km - b.km) : list.sort((a, b) => a.name.localeCompare(b.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, me]);
  const unplaced = open.filter((p) => !hasLocation(p));

  // Fit the map around you and your nearest few projects (or all projects without your location)
  const fit = [
    ...(me ? [[me.lat, me.lng]] : []),
    ...placed.slice(0, me ? 5 : placed.length).map((p) => [p.latitude, p.longitude]),
  ];

  const markers = placed.map((p) => ({
    id: p.id,
    lat: p.latitude,
    lng: p.longitude,
    color: p.health.color,
    popup: (
      <div className="map-popup">
        <strong>{p.name}</strong>
        <div>{p.progressPct}% complete · {p.health.tooEarly ? 'Too early' : p.health.label}</div>
        {p.km != null && <div>{formatKm(p.km)}</div>}
        <button type="button" className="btn btn--primary" onClick={() => navigate(`/projects/${p.id}`)}>Open project</button>
      </div>
    ),
  }));

  const canSetLocation = ['owner', 'office_admin'].includes(user.role);

  return (
    <div className="screen">
      <div className="screen__head screen__head--split">
        <h1>{user.role === 'supervisor' ? 'Sites map' : user.role === 'employee' ? 'Jobs map' : 'Project map'}</h1>
        {canSetLocation && <Link className="btn btn--secondary" to="/projects">List view</Link>}
      </div>

      <div className="map-status" aria-live="polite">
        {finding && <span className="muted">Finding your location…</span>}
        {!finding && me && <span className="muted">Showing projects nearest to you first.</span>}
        {!finding && locError && (
          <span className="muted">{locError} <button type="button" className="btn btn--link" onClick={locate}>Try again</button></span>
        )}
      </div>

      <MapView markers={markers} me={me} fit={fit} label="Projects map" />
      <p className="muted small map-legend">
        <span className="dot dot--green" /> On track <span className="dot dot--yellow" /> Watch or too early <span className="dot dot--red" /> Late <span className="dot dot--me" /> You
      </p>

      {error && <p className="field__error">{error.message}</p>}

      <h2 className="form-section">{me ? 'Nearest to you' : 'Projects on the map'}</h2>
      {data && placed.length === 0 && (
        <div className="card empty"><p className="muted">No projects have a map location yet.{canSetLocation ? ' Open a project, go to Details and set its location.' : ''}</p></div>
      )}
      <ul className="list">
        {placed.map((p) => (
          <li key={p.id}>
            <Link to={`/projects/${p.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{p.name}</strong>
                <span className="muted small">{[p.suburb, p.km != null && formatKm(p.km), `${p.progressPct}% complete`].filter(Boolean).join(' · ')}</span>
              </div>
              <HealthChip health={p.health} />
            </Link>
          </li>
        ))}
      </ul>

      {unplaced.length > 0 && (
        <p className="muted small">
          {unplaced.length === 1 ? '1 project has' : `${unplaced.length} projects have`} no map location yet: {unplaced.map((p) => p.name).join(', ')}.
        </p>
      )}
    </div>
  );
}
