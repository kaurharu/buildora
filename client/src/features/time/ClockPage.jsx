// A worker's own clock (F1): clock in on site with GPS, clock out, and see your hours
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { getMyLocation } from '../map/geo.js';
import { formatDay } from '../projects/labels.js';
import { BREAKS, hoursText, timeText } from './hours.js';

const URL = '/api/v1/time-entries';

async function myLocation() {
  const { lat, lng, accuracy } = await getMyLocation({ exact: true });
  return { latitude: lat, longitude: lng, accuracy };
}

// Redraws every half minute, so "3 h 12 min so far" stays right
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export default function ClockPage() {
  const toast = useToast();
  const now = useNow();
  const { data, error, setData, reload } = useLoad(() => api(`${URL}/mine`));
  const [siteId, setSiteId] = useState('');
  const [breakMinutes, setBreakMinutes] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { open, sites, entries, weekMinutes } = data;
  const chosen = siteId || (sites.length === 1 ? sites[0].id : '');

  async function run(fn) {
    setMessage(null);
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setMessage(err.fields ? Object.values(err.fields)[0] : err.message);
      // Already clocked in or out on another phone or tab: show what is true now
      if (['ALREADY_CLOCKED_IN', 'NOT_CLOCKED_IN'].includes(err.code)) await reload();
    } finally {
      setBusy(false);
    }
  }

  const clockIn = () => run(async () => {
    setData(await api(`${URL}/clock-in`, { method: 'POST', body: { projectId: chosen, location: await myLocation() } }));
    setBreakMinutes(0);
    toast('Clocked in');
  });
  const clockOut = () => run(async () => {
    const location = await myLocation().catch(() => null); // no GPS must never stop someone going home
    setData(await api(`${URL}/clock-out`, { method: 'POST', body: { breakMinutes, location } }));
    toast('Clocked out');
  });

  return (
    <div className="screen narrow">
      <h1>Clock in and out</h1>
      <ErrorBox title={message} />
      {open ? (
        <section className="card">
          <h2 className="card__title">You are clocked in</h2>
          <p><strong>{open.projectName}</strong></p>
          <p>Since {timeText(open.clockedInAt)}, {formatDay(open.workDate)} · {hoursText(Math.max(0, Math.floor((now - new Date(open.clockedInAt)) / 60_000)))} so far</p>
          <div className="field">
            <label htmlFor="break">Unpaid break</label>
            <select id="break" className="select select--block" value={breakMinutes} onChange={(e) => setBreakMinutes(Number(e.target.value))}>
              {BREAKS.map(([m, text]) => <option key={m} value={m}>{text}</option>)}
            </select>
          </div>
          <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={clockOut}>{busy ? 'Clocking out…' : 'Clock out'}</button>
        </section>
      ) : (
        <section className="card">
          <h2 className="card__title">Which site are you at?</h2>
          {sites.length === 0 && <p className="muted">You are not on any site yet. The office adds you to a project.</p>}
          <div className="radio-cards" role="radiogroup" aria-label="Site">
            {sites.map((s) => (
              <label key={s.id} className={chosen === s.id ? 'radio-card is-on' : 'radio-card'}>
                <input type="radio" name="site" checked={chosen === s.id} onChange={() => setSiteId(s.id)} />
                {[s.name, s.suburb].filter(Boolean).join(', ')}
              </label>
            ))}
          </div>
          {sites.find((s) => s.id === chosen)?.hasLocation === false && (
            <p className="field__hint">This site has no place on the map yet, so nobody can clock in. Ask the office to set it.</p>
          )}
          <button type="button" className="btn btn--primary btn--block" disabled={busy || !chosen} onClick={clockIn}>{busy ? 'Checking your location…' : 'Clock in'}</button>
        </section>
      )}
      <p className="muted small">Buildora checks your location only when you tap Clock in or Clock out. It saves how far you were from the site, not where you were.</p>

      <h2 className="form-section">Your hours</h2>
      <p>This week: <strong>{hoursText(weekMinutes)}</strong></p>
      {entries.length === 0 && <div className="card empty"><p className="muted">No hours in the last two weeks.</p></div>}
      <ul className="list">
        {entries.map((e) => (
          <li key={e.id} className="list-card">
            <div className="list-card__main">
              <strong>{formatDay(e.workDate)} · {hoursText(e.workedMinutes)}</strong>
              <span className="muted">{e.projectName}</span>
              <span className="muted small">
                {timeText(e.clockedInAt)} to {timeText(e.clockedOutAt)}{e.breakMinutes > 0 && ` · ${e.breakMinutes} min break`}
              </span>
              {e.inBy && <span className="small">Clocked in by {e.inBy}: {e.inReason}</span>}
              {e.outBy && <span className="small">Clocked out by {e.outBy}: {e.outReason}</span>}
              {e.outOnSite === false && <span className="small">Clocked out away from the site</span>}
              {e.outOnSite === null && !e.outBy && <span className="small">Clocked out without a location</span>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
