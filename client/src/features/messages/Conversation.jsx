// The messages of one conversation, and the box to write a new one.
// While it is open, it asks the API every few seconds for anything newer than the last message (polling).
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { formatDay } from '../projects/labels.js';
import { dayBox, timeText } from '../time/hours.js';

const EVERY_MS = 10_000;

export default function Conversation({ staffId, office = false, onPerson }) {
  const { user } = useAuth();
  const url = `/api/v1/messages/${staffId}`;
  const [messages, setMessages] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState(null);
  const [text, setText] = useState('');
  const [isNote, setIsNote] = useState(false);
  const [problem, setProblem] = useState({});
  const [busy, setBusy] = useState(false);
  const lastId = useRef('0');
  const end = useRef(null);

  // The same message can arrive twice (sent here, then found by asking), so each id is kept once
  const add = useCallback((more, older = false) => setMessages((old) => {
    const known = new Set((old ?? []).map((m) => m.id));
    const fresh = more.filter((m) => !known.has(m.id));
    return older ? [...fresh, ...(old ?? [])] : [...(old ?? []), ...fresh].sort((a, b) => Number(a.id) - Number(b.id));
  }), []);

  useEffect(() => {
    let open = true;
    let timer;
    async function load() {
      try {
        const first = lastId.current === '0';
        if (first || document.visibilityState === 'visible') {
          const data = await api(first ? url : `${url}?after=${lastId.current}`);
          if (!open) return;
          onPerson?.(data.person);
          setError(null);
          add(data.messages);
          if (first) setHasMore(data.hasMore);
          const newest = data.messages.at(-1);
          if (newest) {
            lastId.current = newest.id;
            await api(`${url}/read`, { method: 'POST', body: { lastId: newest.id } });
          }
        }
      } catch (err) {
        if (open) setError(err.message);
      }
      if (open) timer = setTimeout(load, EVERY_MS);
    }
    load();
    return () => {
      open = false;
      clearTimeout(timer);
    };
  }, [url, add, onPerson]);

  // Keep the newest message in view, but not while someone loads older ones
  const newestId = messages?.at(-1)?.id;
  useEffect(() => {
    if (newestId) end.current?.scrollIntoView?.({ block: 'nearest' });
  }, [newestId]);

  async function loadOlder() {
    try {
      const data = await api(`${url}?before=${messages[0].id}`);
      add(data.messages, true);
      setHasMore(data.hasMore);
    } catch (err) {
      setProblem({ message: err.message });
    }
  }

  async function send(e) {
    e.preventDefault();
    setProblem({});
    setBusy(true);
    try {
      const { message } = await api(url, { method: 'POST', body: { body: text, kind: isNote ? 'note' : 'message' } });
      add([message]);
      setText('');
      setIsNote(false);
    } catch (err) {
      setProblem({ field: err.fields?.body, message: err.fields ? null : err.message });
    } finally {
      setBusy(false);
    }
  }

  if (!messages) return error ? <p className="field__error">{error}</p> : <p className="muted">Loading…</p>;
  return (
    <>
      {error && <p className="muted small" role="status">No connection. New messages appear when it is back.</p>}
      {hasMore && <button type="button" className="btn btn--secondary btn--block" onClick={loadOlder}>Show older messages</button>}
      {messages.length === 0 && <div className="card empty"><p className="muted">No messages yet. Write the first one below.</p></div>}
      <ol className="chat" aria-label="Messages">
        {messages.map((m, n) => {
          const day = dayBox(new Date(m.at));
          const mine = office ? m.authorId !== staffId : m.authorId === user.id;
          return (
            <li key={m.id} className="chat__item">
              {(n === 0 || dayBox(new Date(messages[n - 1].at)) !== day) && <p className="chat__day">{formatDay(day)}</p>}
              <div className={`chat__bubble${mine ? ' is-mine' : ''}${m.kind === 'note' ? ' is-note' : ''}`}>
                {m.kind === 'note' && <strong className="small">Note, only the office sees this</strong>}
                <p>{m.body}</p>
                <span className="small">{m.authorId === user.id ? 'You' : m.authorName}, {timeText(m.at)}</span>
              </div>
            </li>
          );
        })}
      </ol>
      <form className="card" onSubmit={send} noValidate>
        <ErrorBox title={problem.message} />
        <Field id="message" label={isNote ? 'Note' : 'Message'} as="textarea" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} error={problem.field} />
        {office && (
          <label className="check">
            <input type="checkbox" checked={isNote} onChange={(e) => setIsNote(e.target.checked)} />
            Only a note for the office, for example about a phone call
          </label>
        )}
        <button type="submit" className="btn btn--primary btn--block" disabled={busy || !text.trim()}>{isNote ? 'Save note' : 'Send'}</button>
      </form>
      <div ref={end} />
    </>
  );
}
