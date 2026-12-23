// A worker's own clock (F1): clock in on site with GPS, clock out, and see your hours
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { getMyLocation } from '../map/geo.js';
import { formatDay } from '../projects/labels.js';
import EntryDetails from './EntryDetails.jsx';
import { BREAKS, dayBox, hoursText, timeText } from './hours.js';
import { add, isClock, sync } from '../../offline/outbox.js';
import { useOutbox, useSent } from '../../offline/hooks.js';

const URL = '/api/v1/time-entries';

async function myLocation() {
  const { lat, lng, accuracy } = await getMyLocation({ exact: true });
  return { latitude: lat, longitude: lng, accuracy };
}

// The page as it will be when the waiting taps have arrived
function withWaiting(data, taps) {
  return taps.reduce((page, { id, kind, data: tap, madeAt }) => {
    const at = new Date(madeAt).toISOString();
    if (kind === 'clock-in') {
      const site = page.sites.find((s) => s.id === tap.projectId);
      return { ...page, open: { id, projectName: site?.name, workDate: dayBox(new Date(madeAt)), clockedInAt: at, clockedOutAt: null, breakMinutes: 0, waiting: true } };
    }
    if (!page.open) return page;
    const workedMinutes = Math.floor((madeAt - new Date(page.open.clockedInAt)) / 60_000) - tap.breakMinutes;
    return { ...page, open: null, entries: [{ ...page.open, clockedOutAt: at, breakMinutes: tap.breakMinutes, workedMinutes, waiting: true }, ...page.entries] };
  }, data);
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
  const { data: loaded, error, setData, reload } = useLoad(() => api(`${URL}/mine`));
  const taps = useOutbox().filter((i) => isClock(i) && i.status === 'waiting');
  useSent((item) => { if (isClock(item)) reload(); });
  const [siteId, setSiteId] = useState('');
  const [breakMinutes, setBreakMinutes] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!loaded) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { open, sites, entries, weekMinutes } = withWaiting(loaded, taps);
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

  // Without internet the tap waits on the phone with its real time. Earlier taps always go first.
  // The id goes along each time, so a tap that did arrive is not counted twice.
  async function send(kind, title, body, done) {
    const tap = { id: crypto.randomUUID(), kind, title, data: body, madeAt: Date.now() };
    if (taps.length === 0) {
      try {
        setData(await api(`${URL}/${kind}`, { method: 'POST', body: { ...body, requestId: tap.id } }));
        toast(done);
        return;
      } catch (err) {
        if (err.code !== 'NETWORK_ERROR') throw err;
      }
    }
    if (body.breakMinutes > 0 && body.breakMinutes * 60_000 >= tap.madeAt - new Date(open.clockedInAt)) {
      throw new Error('Your break cannot be longer than the time you were on site.');
    }
    await add(tap);
    toast(`${done}. It is sent when you have internet.`);
    sync();
  }

  const clockIn = () => run(async () => {
    await send('clock-in', `Clock in at ${sites.find((s) => s.id === chosen).name}`, { projectId: chosen, location: await myLocation() }, 'Clocked in');
    setBreakMinutes(0);
  });
  const clockOut = () => run(async () => {
    const location = await myLocation().catch(() => null); // no GPS must never stop someone going home
    await send('clock-out', `Clock out from ${open.projectName}`, { breakMinutes, location }, 'Clocked out');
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
          {open.waiting && <p className="muted small">Waiting to be sent</p>}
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
            <EntryDetails entry={e} />
            {e.approved && <span className="chip">Approved</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
