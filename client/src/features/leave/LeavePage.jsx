// Leave (F2, 3.6): the office answers requests. A worker or supervisor sees their own.
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { hoursText } from '../time/hours.js';
import MyLeave from './MyLeave.jsx';
import { balanceText, daysText, LEAVE_TYPES } from './labels.js';

const URL = '/api/v1/leave';

function Summary({ r }) {
  return (
    <>
      <strong>{r.fullName}</strong>
      <span>{daysText(r)}</span>
      <span className="muted">{LEAVE_TYPES[r.type]}{r.paidMinutes > 0 && ` · ${hoursText(r.paidMinutes)}`}</span>
      {r.note && <span className="small">{r.note}</span>}
    </>
  );
}

function Waiting({ r, act }) {
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const left = r.balance && { annual: r.balance.annualMinutes, personal: r.balance.personalMinutes }[r.type];
  const decline = async (e) => {
    e.preventDefault();
    const err = await act(`/${r.id}/decline`, { reason }, 'Declined');
    setError(err?.fields?.reason || null);
  };
  return (
    <li className="list-card leave-ask">
      <div className="list-card__main">
        <Summary r={r} />
        {left !== undefined && left !== null && <span className="small">Has {balanceText(left)}. After this: {balanceText(left - r.paidMinutes)}.</span>}
        {r.shiftCount > 0 && <span className="small">{r.shiftCount === 1 ? '1 shift' : `${r.shiftCount} shifts`} on these days will be taken off the roster.</span>}
      </div>
      {declining ? (
        <form onSubmit={decline} noValidate>
          <Field id={`why-${r.id}`} label="Why not?" value={reason} onChange={(e) => setReason(e.target.value)} error={error} maxLength={300} autoComplete="off" hint={`${r.fullName} sees this`} />
          <div className="row">
            <button type="button" className="btn btn--secondary" onClick={() => setDeclining(false)}>Back</button>
            <button type="submit" className="btn btn--danger">Decline</button>
          </div>
        </form>
      ) : (
        <div className="profile-actions">
          <button type="button" className="btn btn--primary" aria-label={`Approve ${r.fullName}`} onClick={() => act(`/${r.id}/approve`, undefined, 'Approved')}>Approve</button>
          <button type="button" className="btn btn--secondary" aria-label={`Decline ${r.fullName}`} onClick={() => setDeclining(true)}>Decline</button>
        </div>
      )}
    </li>
  );
}

function OfficeLeave() {
  const toast = useToast();
  const { data, error, setData, reload } = useLoad(() => api(URL));
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;

  async function act(path, body, text) {
    try {
      setData(await api(`${URL}${path}`, { method: 'POST', body }));
      toast(text);
      return null;
    } catch (err) {
      if (!err.fields) toast(err.message);
      if (err.code === 'ALREADY_DECIDED') await reload();
      return err;
    }
  }

  return (
    <div className="screen narrow">
      <h1>Leave</h1>
      <h2 className="form-section">Waiting for your answer</h2>
      {data.waiting.length === 0 && <div className="card empty"><p className="muted">Nothing is waiting.</p></div>}
      <ul className="list">{data.waiting.map((r) => <Waiting key={r.id} r={r} act={act} />)}</ul>
      <h2 className="form-section">Away now or soon</h2>
      {data.upcoming.length === 0 && <div className="card empty"><p className="muted">Nobody has leave planned.</p></div>}
      <ul className="list">
        {data.upcoming.map((r) => (
          <li key={r.id} className="list-card">
            <div className="list-card__main"><Summary r={r} /></div>
            <button type="button" className="link-button small danger-link" aria-label={`Cancel the leave of ${r.fullName}`} onClick={() => act(`/${r.id}/cancel`, undefined, 'Leave cancelled')}>Cancel leave</button>
          </li>
        ))}
      </ul>
      {data.earlier.length > 0 && <h2 className="form-section">Earlier</h2>}
      <ul className="list">
        {data.earlier.map((r) => (
          <li key={r.id} className="list-card">
            <div className="list-card__main"><Summary r={r} />{r.declineReason && <span className="small">Reason: {r.declineReason}</span>}</div>
            <StatusChip status={r.status} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function LeavePage() {
  return ['owner', 'office_admin'].includes(useAuth().user.role) ? <OfficeLeave /> : <MyLeave />;
}
