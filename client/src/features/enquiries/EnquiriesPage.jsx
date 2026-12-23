// Enquiries between contractors (5.16): what others ask us, and what we asked
import { Link, useSearchParams } from 'react-router-dom';
import { usePages } from '../../hooks/usePages.js';
import LoadMore from '../../components/LoadMore.jsx';
import { formatDay } from '../projects/labels.js';
import { dayBox } from '../time/hours.js';

const TABS = [['received', 'Received'], ['sent', 'Sent']];

export default function EnquiriesPage() {
  const [params, setParams] = useSearchParams();
  const box = params.get('box') === 'sent' ? 'sent' : 'received';
  const list = usePages(`/api/v1/enquiries?box=${box}`);
  return (
    <div className="screen narrow">
      <div className="screen__head screen__head--split">
        <h1>Enquiries</h1>
        <Link className="btn btn--primary" to="/subcontractors?tab=find">+ Find a contractor</Link>
      </div>
      <div className="segmented tabs" role="tablist" aria-label="Enquiries">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={box === key} className={`segmented__item${box === key ? ' is-active' : ''}`} onClick={() => setParams(key === 'sent' ? { box: 'sent' } : {}, { replace: true })}>{label}</button>
        ))}
      </div>
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.error && <p className="field__error">{list.error.message}</p>}
      {!list.loading && list.items?.length === 0 && (
        <div className="card empty">
          <strong>{box === 'sent' ? 'You have not asked anyone yet' : 'No enquiries yet'}</strong>
          <p className="muted">{box === 'sent' ? 'Find a contractor and ask if they have time for your job.' : 'Other contractors find you by your trades and your suburb. You can set the suburb on My profile, under Business.'}</p>
        </div>
      )}
      <ul className="list">
        {list.items?.map((e) => (
          <li key={e.id}>
            <Link to={`/enquiries/${e.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{e.subject}</strong>
                <span className="muted">{e.otherName}</span>
                <span className="muted small message-preview">{e.lastFromUs && 'You: '}{e.lastBody}</span>
                <span className="muted small">{formatDay(dayBox(new Date(e.lastAt)))}</span>
              </div>
              {e.unread > 0 && <span className="status-chip status-chip--pending">{e.unread} new</span>}
              {e.closed && <span className="status-chip status-chip--archived">Closed</span>}
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore list={list} />
    </div>
  );
}
