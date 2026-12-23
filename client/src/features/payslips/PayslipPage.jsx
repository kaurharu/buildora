// One payslip (F6, F7), as the worker and the office see it
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, downloadFile } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import { money } from '../materials/money.js';
import { formatDay } from '../projects/labels.js';
import { hoursText } from '../time/hours.js';

export default function PayslipPage() {
  const { id } = useParams();
  const office = ['owner', 'office_admin'].includes(useAuth().user.role);
  const url = `/api/v1/payslips/${id}`;
  const { data, error } = useLoad(() => api(url), [url]);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const s = data?.payslip;
  const back = office
    ? <Link to={s ? `/payroll/${s.payRunId}` : '/payroll'} className="back-link">‹ {s ? s.number : 'Payroll'}</Link>
    : <Link to="/payslips" className="back-link">‹ Payslips</Link>;
  if (error) return <div className="screen">{back}<p className="field__error">{error.message}</p></div>;
  if (!s) return <div className="screen"><p className="muted">Loading…</p></div>;

  async function download() {
    setBusy(true);
    setMessage(null);
    try {
      await downloadFile(`${url}/pdf`, `Payslip-${s.payOn}.pdf`);
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      {back}
      <h1>Payslip</h1>
      <ErrorBox title={message} />
      <section className="card">
        <h2 className="card__title">{s.workerName}</h2>
        <dl className="details">
          <dt>Employer</dt><dd>{s.employerName}</dd>
          <dt>Pay period</dt><dd>{formatDay(s.firstDay)} to {formatDay(s.lastDay)}</dd>
          <dt>Payday</dt><dd>{formatDay(s.payOn)}</dd>
        </dl>
        <ul className="sample-list">
          {s.lines.map((l, n) => (
            <li key={n} className="sample-list__row">
              <span>{l.label}{l.minutes && <><br /><span className="muted small">{hoursText(l.minutes)} at {money(l.rate)} an hour</span></>}</span>
              <span>{money(l.amount)}</span>
            </li>
          ))}
        </ul>
        <dl className="details order-sums">
          <dt>Before tax</dt><dd>{money(s.gross)}</dd>
          <dt>Income tax</dt><dd>−{money(s.tax)}</dd>
          {Number(s.reimbursed) > 0 && <><dt>Claims paid back</dt><dd>{money(s.reimbursed)}</dd></>}
          <dt>{office ? 'Net pay' : 'You get'}</dt><dd>{money(s.net)}</dd>
        </dl>
      </section>
      <section className="card">
        <h2 className="card__title">Super</h2>
        <p><strong>{money(s.superAmount)}</strong> ({s.superRate}%), paid on top to {s.superFund || 'a super fund that is not filled in yet'}.</p>
      </section>
      <section className="card">
        <h2 className="card__title">Since {formatDay(s.year.from)}</h2>
        <dl className="details order-sums">
          <dt>Before tax</dt><dd>{money(s.year.gross)}</dd>
          <dt>Income tax</dt><dd>{money(s.year.tax)}</dd>
          <dt>Super</dt><dd>{money(s.year.superAmount)}</dd>
        </dl>
      </section>
      <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={download}>Download PDF</button>
      {!office && <p className="muted small">Something wrong? Ask your office. They can correct it in the next pay run.</p>}
    </div>
  );
}
