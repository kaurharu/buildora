// The contractor directory (CT-06): business name, trades and place only, never private details
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { usePages } from '../../hooks/usePages.js';
import LoadMore from '../../components/LoadMore.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { useToast } from '../../components/Toast.jsx';
import { profileLine } from './profileText.js';

export default function FindContractors() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [trade, setTrade] = useState('');
  const [added, setAdded] = useState({}); // id: true, for the ones added on this screen
  const [busyId, setBusyId] = useState(null);
  const trades = useLoad(() => api('/api/v1/contractors/trades'));
  const list = usePages(`/api/v1/contractors?trade=${trade}&q=${encodeURIComponent(q.trim())}`);

  async function add(c) {
    setBusyId(c.id);
    try {
      await api('/api/v1/subcontractors', { method: 'POST', body: { contractorId: c.id } });
      setAdded((a) => ({ ...a, [c.id]: true }));
      toast(`${c.businessName} added`);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <input className="search" type="search" aria-label="Search contractors" placeholder="Search name or suburb" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="field">
        <label htmlFor="trade">Trade</label>
        <select id="trade" className="select select--block" value={trade} onChange={(e) => setTrade(e.target.value)}>
          <option value="">All trades</option>
          {trades.data?.items.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.count})</option>)}
        </select>
      </div>

      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.error && <p className="field__error">{list.error.message}</p>}
      {!list.loading && list.items?.length === 0 && (
        <div className="card empty">
          <strong>No contractors found</strong>
          <p className="muted">{q.trim() || trade ? 'Try another name, suburb or trade.' : 'There are no other businesses on Buildora yet.'}</p>
        </div>
      )}
      <ul className="list">
        {list.items?.map((c) => {
          const mine = c.listStatus === 'active' || added[c.id];
          return (
            <li key={c.id} className="list-card">
              <div className="list-card__main">
                <strong>{c.businessName}</strong>
                <span className="muted">{profileLine(c)}</span>
                <Link to={`/enquiries/new/${c.id}`} aria-label={`Send an enquiry to ${c.businessName}`}>Send an enquiry</Link>
              </div>
              {mine && <Link to={`/subcontractors/${c.id}`}>In my list</Link>}
              {!mine && c.listStatus === 'expired' && <Link to={`/subcontractors/${c.id}`} aria-label={`${c.businessName}, expired`}><StatusChip status="expired" /></Link>}
              {!mine && !c.listStatus && (
                <button type="button" className="btn btn--secondary" aria-label={`Add ${c.businessName}`} disabled={busyId === c.id} onClick={() => add(c)}>Add</button>
              )}
            </li>
          );
        })}
      </ul>
      <LoadMore list={list} />
    </>
  );
}
