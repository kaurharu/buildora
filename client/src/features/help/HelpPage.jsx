// Help: the guides of the person's own role, with buttons to each topic. Below them the PDF manual, if the Platform Admin uploaded one.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { uploadManual } from '../../api/upload.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import Icon from '../../components/Icon.jsx';
import { useToast } from '../../components/Toast.jsx';
import { menuKey } from '../../config/menus.js';
import { useLoad } from '../../hooks/useLoad.js';
import { GROUPS, guidesFor } from './guides.js';

const LINK_MS = 9 * 60 * 1000; // the link to the file works for 10 minutes
const day = (iso) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });

function ManageManual({ manual, onChange }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  async function run(action, message) {
    setBusy(true);
    try {
      onChange(await action());
      toast(message);
    } catch (err) {
      toast(Object.values(err.fields || {})[0] || err.message);
    } finally {
      setBusy(false);
      setAsking(false);
    }
  }
  function choose(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) run(() => uploadManual(file), 'Manual saved');
  }
  return (
    <section className="card">
      <h2 className="card__title">{manual ? 'Replace the manual' : 'Upload the manual'}</h2>
      <p className="muted">One PDF, up to 10 MB. Everybody who signs in can open it.</p>
      <label className={`btn btn--secondary file-button${busy ? ' is-busy' : ''}`}>
        {busy ? 'Saving…' : 'Choose a PDF'}
        <input type="file" className="visually-hidden" accept="application/pdf" disabled={busy} onChange={choose} />
      </label>
      {manual && (
        <button type="button" className="btn btn--link danger-link" disabled={busy} onBlur={() => setAsking(false)}
          onClick={() => (asking ? run(() => api('/api/v1/help/manual', { method: 'DELETE' }), 'Manual removed') : setAsking(true))}>
          {asking ? 'Yes, remove it' : 'Remove the manual'}
        </button>
      )}
    </section>
  );
}

const INTROS = {
  owner: ['Help for employers', 'Run your projects, people and money in Buildora.', 'Contact Buildora.'],
  office_admin: ['Help for office admins', 'Guides for the work your employer gave you.', 'Ask your employer.'],
  supervisor: ['Help for supervisors', 'Run your sites: jobs, crew, deliveries and safety.', 'Ask your employer.'],
  employee_tfn: ['Help for employees', 'Your jobs, hours, leave and pay.', 'Ask your employer.'],
  employee_abn: ['Help for ABN workers', 'Your jobs, hours and invoices.', 'Ask your employer.'],
  client: ['Help for clients', 'Follow your project, answer quotes and ask for changes.', 'Ask your builder.'],
  platform_admin: ['Help for the Platform Admin', 'Look after the contractors and the settings of Buildora.', ''],
};

// *Word* in a guide is the name of a button, shown in bold
const rich = (text) => text.split('*').map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));

function Guide({ guide }) {
  return (
    <details className="guide">
      <summary><span>{guide.title}</span></summary>
      <div className="guide__body">
        <p className="muted">{guide.when}</p>
        <ol className="guide__steps">{guide.steps.map((step) => <li key={step}>{rich(step)}</li>)}</ol>
        <div className="guide__box"><strong>Example</strong><p>{rich(guide.example)}</p></div>
        {guide.tip && <div className="guide__box guide__box--tip"><strong>Good to know</strong><p>{rich(guide.tip)}</p></div>}
        {guide.screen && <Link className="btn btn--primary" to={guide.screen[0]}>Open {guide.screen[1]}</Link>}
      </div>
    </details>
  );
}

export default function HelpPage() {
  const { user } = useAuth();
  const { data, error, reload, setData } = useLoad(() => api('/api/v1/help/manual'), []);
  const [q, setQ] = useState('');
  const top = useRef(null);
  useEffect(() => {
    const timer = setInterval(reload, LINK_MS);
    return () => clearInterval(timer);
  }, [reload]);
  const manual = data?.manual;
  const isPlatform = user.role === 'platform_admin';
  const [title, intro, ask] = INTROS[menuKey(user)];

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = guidesFor(user).filter((g) => {
    const text = [g.title, g.when, ...g.steps, g.example, g.tip].join(' ').replaceAll('*', '').toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const topics = Object.entries(GROUPS)
    .map(([key, [name, icon]]) => ({ key, name, icon, guides: found.filter((g) => g.group === key) }))
    .filter((topic) => topic.guides.length);
  const goTo = (key) => {
    const heading = document.getElementById(`help-${key}`);
    heading.scrollIntoView({ block: 'start' });
    heading.focus({ preventScroll: true });
  };

  return (
    <div className="screen help-page">
      <h1 ref={top} tabIndex={-1}>{title}</h1>
      <p className="muted">{intro}</p>
      <input className="search" type="search" aria-label="Search the help" placeholder="Search, for example password" value={q} onChange={(e) => setQ(e.target.value)} />

      {!words.length && (
        <nav className="help-topics" aria-label="Help topics">
          {topics.map((t) => (
            <button key={t.key} type="button" className="help-topic" onClick={() => goTo(t.key)}>
              <Icon name={t.icon} />
              <span>{t.name}</span>
              <span className="muted small">{t.guides.length} {t.guides.length === 1 ? 'guide' : 'guides'}</span>
            </button>
          ))}
        </nav>
      )}
      {!topics.length && <p>No guide found. Try one word, such as password.</p>}
      {topics.map((t) => (
        <section key={t.key} className="help-section">
          <div className="help-section__head">
            <h2 id={`help-${t.key}`} tabIndex={-1}>{t.name}</h2>
            {!words.length && <button type="button" className="link-button" onClick={() => { top.current.scrollIntoView({ block: 'center' }); top.current.focus({ preventScroll: true }); }}>All topics</button>}
          </div>
          {t.guides.map((guide) => <Guide key={`${guide.title}:${guide.roles}`} guide={guide} />)}
        </section>
      ))}

      {error && <p className="field__error">{error.message}</p>}
      {manual && (
        <section className="card">
          <h2 className="card__title">User manual</h2>
          <p className="muted">Everything in one PDF, to print or keep. Last updated {day(manual.uploadedAt)}.</p>
          {manual.url && <a className="btn btn--secondary" href={manual.url} target="_blank" rel="noreferrer">Open the manual</a>}
          {!manual.url && <p className="field__error">The manual cannot be opened right now. Please try again later.</p>}
        </section>
      )}
      {data && isPlatform && <ManageManual manual={manual} onChange={setData} />}
      {ask && <p className="muted">Still stuck? {ask}</p>}
    </div>
  );
}
