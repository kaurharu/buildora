// One subcontractor: public profile, insurance and licences, private notes, Expire and Un-expire (CT-09)
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import Field from '../../components/Field.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { useToast } from '../../components/Toast.jsx';
import SubcontractorDocuments from './SubcontractorDocuments.jsx';
import { placeOf, ratingText } from './profileText.js';

function Notes({ value, onSave }) {
  const [notes, setNotes] = useState(value || '');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    await onSave(notes);
    setBusy(false);
  }
  return (
    <form className="card" onSubmit={submit}>
      <Field id="notes" label="Private notes" optional as="textarea" rows={4} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} hint="Only your office can see these" />
      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save notes'}</button>
    </form>
  );
}

export default function SubcontractorPage() {
  const { id } = useParams();
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`/api/v1/subcontractors/${id}`), [id]);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  if (error) return <div className="screen"><Link to="/subcontractors" className="back-link">‹ Subcontractors</Link><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const s = data.subcontractor;
  const expired = s.status === 'expired';

  async function send(path, options, done) {
    setBusy(true);
    try {
      setData(await api(`/api/v1/subcontractors/${id}/${path}`, options));
      setAsking(false);
      setReason('');
      toast(done);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <Link to="/subcontractors" className="back-link">‹ Subcontractors</Link>
      <div className="screen__head">
        <h1>{s.businessName}</h1>
        {expired && <StatusChip status="expired" />}
        {s.accountStatus !== 'active' && <StatusChip status={s.accountStatus} />}
      </div>
      {expired && (
        <div className="info-box"><p>You expired this subcontractor, so you can&apos;t give them new work.{s.expiredReason && <> Reason: {s.expiredReason}</>}</p></div>
      )}
      {s.accountStatus === 'pending' && <div className="info-box"><p>Buildora has to activate this account before the owner can sign in. You get a notification when it&apos;s done.</p></div>}
      <div className="card">
        <dl className="details">
          <dt>Trades</dt><dd>{s.trades.join(', ') || 'Not given'}</dd>
          <dt>Based in</dt><dd>{placeOf(s) || 'Not given'}</dd>
          <dt>Rating</dt><dd>{s.ratingCount > 0 ? ratingText(s) : 'No ratings yet'}</dd>
        </dl>
        {s.accountStatus === 'active' && <Link to={`/enquiries/new/${s.id}`}>Send an enquiry</Link>}
      </div>
      <SubcontractorDocuments key={`documents-${s.id}`} sub={s} />
      <Notes key={s.id} value={s.notes} onSave={(notes) => send('notes', { method: 'PUT', body: { notes } }, 'Notes saved')} />

      {expired && (
        <button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={() => send('unexpire', { method: 'POST' }, 'Back in your list')}>Un-expire</button>
      )}
      {!expired && !asking && <button type="button" className="btn btn--danger btn--block" onClick={() => setAsking(true)}>Expire</button>}
      {!expired && asking && (
        <form className="card confirm" onSubmit={(e) => { e.preventDefault(); send('expire', { method: 'POST', body: { reason } }, 'Subcontractor expired'); }}>
          <strong>Expire {s.businessName}?</strong>
          <p className="muted">They leave your list and can&apos;t get new work from you. Their own Buildora account doesn&apos;t change, and you can undo this.</p>
          <Field id="reason" label="Reason" optional maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} hint="Only your office can see it" />
          <div className="row">
            <button type="button" className="btn btn--link" onClick={() => setAsking(false)}>Cancel</button>
            <button type="submit" className="btn btn--danger" disabled={busy}>Yes, expire</button>
          </div>
        </form>
      )}
    </div>
  );
}
