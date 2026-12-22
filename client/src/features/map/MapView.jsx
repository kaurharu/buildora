// The map itself (Leaflet with free OpenStreetMap tiles). Kept in one file so tests can swap it out.
import { useEffect } from 'react';
import { MapContainer, TileLayer, Circle, CircleMarker, Popup, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { AUSTRALIA } from './geo.js';

const HEALTH_COLOURS = { green: '#1E7B4C', yellow: '#D99A00', red: '#C2372B' };

// Moves the map so every point is in view
function FitTo({ points }) {
  const map = useMap();
  const key = JSON.stringify(points);
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 14);
    else if (points.length > 1) map.fitBounds(points, { padding: [40, 40], maxZoom: 14 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}

function ClickToPlace({ onPlace }) {
  useMapEvents({ click: (e) => onPlace({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

// area: { lat, lng, metres }, a shaded circle such as a clock-in area (optional).
// markers: [{ id, lat, lng, color, popup }]. me: { lat, lng } or null. onPlace: tap-to-place handler (optional).
export default function MapView({ markers = [], me = null, area = null, onPlace, fit = [], className = 'map', label = 'Map' }) {
  return (
    <div className={className} role="region" aria-label={label}>
      <MapContainer center={AUSTRALIA.center} zoom={AUSTRALIA.zoom} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        <FitTo points={fit} />
        {onPlace && <ClickToPlace onPlace={onPlace} />}
        {area && <Circle center={[area.lat, area.lng]} radius={area.metres} interactive={false} pathOptions={{ color: '#205A53', weight: 1, fillOpacity: 0.12 }} />}
        {me && (
          <CircleMarker center={[me.lat, me.lng]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#2563EB', fillOpacity: 1 }}>
            <Popup>You are here</Popup>
          </CircleMarker>
        )}
        {markers.map((m) => (
          <CircleMarker
            key={m.id}
            center={[m.lat, m.lng]}
            radius={11}
            pathOptions={{ color: '#fff', weight: 2, fillColor: HEALTH_COLOURS[m.color] || '#205A53', fillOpacity: 0.95 }}
          >
            {m.popup && <Popup>{m.popup}</Popup>}
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
