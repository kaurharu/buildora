// Set a project's map location: find the address, use where you are standing, or tap the map
import { useState } from 'react';
import MapView from './MapView.jsx';
import { findAddress, getMyLocation } from './geo.js';

export default function LocationPicker({ form, setForm, error }) {
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);
  const pin = form.latitude !== '' && form.latitude != null ? { lat: Number(form.latitude), lng: Number(form.longitude) } : null;
  const place = ({ lat, lng }) => setForm((f) => ({ ...f, latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) }));
  const addressText = [form.street, form.suburb, form.state, form.postcode].filter(Boolean).join(', ');

  async function run(kind) {
    setBusy(kind);
    setMessage(null);
    try {
      place(kind === 'address' ? await findAddress(addressText) : await getMyLocation());
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="field">
      <span className="field-label">Location on the map <span className="muted">(optional)</span></span>
      <div className="map-tools">
        <button type="button" className="btn btn--secondary" disabled={!addressText || busy} onClick={() => run('address')}>
          {busy === 'address' ? 'Finding…' : 'Find address'}
        </button>
        <button type="button" className="btn btn--secondary" disabled={!!busy} onClick={() => run('me')}>
          {busy === 'me' ? 'Locating…' : 'Use my location'}
        </button>
        {pin && <button type="button" className="btn btn--link" onClick={() => setForm((f) => ({ ...f, latitude: '', longitude: '' }))}>Clear pin</button>}
      </div>
      <MapView className="map map--small" label="Project location" markers={pin ? [{ id: 'pin', lat: pin.lat, lng: pin.lng }] : []} fit={pin ? [[pin.lat, pin.lng]] : []} area={pin && form.geofenceM >= 50 && form.geofenceM <= 1000 ? { ...pin, metres: Number(form.geofenceM) } : null} onPlace={place} />
      <p className="field__hint">{pin ? `Pin set at ${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}. Tap the map to move it.` : 'Tap the map to drop a pin, or use a button above.'}</p>
      {(message || error) && <p className="field__error">{message || error}</p>}
    </div>
  );
}
