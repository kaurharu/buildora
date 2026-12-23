// Activity log (K3): who changed what and when, for the business owner.
// Entries can never be edited or deleted, so this screen only reads.
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';

export const BUSINESS_TYPES = [['', 'Everything'], ['project', 'Projects'], ['stage', 'Stages'], ['job', 'Jobs'], ['file', 'Photos and documents'], ['user', 'Staff'], ['client', 'Clients'], ['supplier', 'Suppliers'], ['subcontractor', 'Subcontractors'], ['work_package', 'Trades on projects'], ['progress_claim', 'Progress claims'], ['job_expense', 'Subcontractor expenses'], ['defect', 'Defects'], ['rating', 'Ratings'], ['swms', 'SWMS'], ['toolbox_talk', 'Toolbox talks'], ['incident', 'Incidents'], ['site_induction', 'Site inductions'], ['material', 'Materials'], ['order', 'Orders'], ['cost_code', 'Cost codes'], ['budget', 'Budgets'], ['quote', 'Quotes'], ['variation', 'Variations'], ['invoice', 'Invoices'], ['employee', 'Employees and pay'], ['time_entry', 'Hours'], ['roster', 'Roster'], ['leave', 'Leave'], ['worker_invoice', 'Worker invoices'], ['expense_claim', 'Expense claims'], ['expense_category', 'Expense categories'], ['pay_run', 'Pay runs'], ['asset', 'Assets'], ['hire', 'Hire'], ['calendar_event', 'Calendar'], ['diary', 'Site diary'], ['brochure', 'Brochures'], ['enquiry', 'Enquiries'], ['person_document', 'Documents of staff'], ['export', 'Downloads of all data'], ['tenant', 'Business and settings']];
const ACTION_LABELS = { create: 'Added', update: 'Changed', delete: 'Deleted' };

// "name: Lot 9 → Lot 9 Ridge Rd"
function changes(entry) {
  if (entry.action !== 'update' || !entry.after) return [];
  return Object.keys(entry.after).map((key) => {
    const show = (v) => (v === null || v === undefined || v === '' ? '(empty)' : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v));
    return `${key}: ${show(entry.before?.[key])} → ${show(entry.after[key])}`;
  });
}

// Also used for the log of the platform itself (features/admin/PlatformAuditPage.jsx)
export default function ActivityLogPage({ url = '/api/v1/audit', title = 'Activity log', types = BUSINESS_TYPES,
  intro = 'Every change in your business, newest first. Entries cannot be edited or deleted.' }) {
  const toast = useToast();
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const [more, setMore] = useState([]);
  const [next, setNext] = useState(undefined);
  const filters = `type=${type}&q=${encodeURIComponent(q.trim())}`;
  const { data, loading, error } = useLoad(async () => {
    const page = await api(`${url}?${filters}`);
    setMore([]);
    setNext(undefined);
    return page;
  }, [filters]);

  const items = [...(data?.items || []), ...more];
  const nextBefore = next === undefined ? data?.nextBefore : next;

  async function loadMore() {
    try {
      const page = await api(`${url}?${filters}&before=${nextBefore}`);
      setMore((m) => [...m, ...page.items]);
      setNext(page.nextBefore);
    } catch (err) {
      toast(err.message);
    }
  }

  return (
    <div className="screen">
      <div className="screen__head">
        <h1>{title}</h1>
        <p className="muted">{intro}</p>
      </div>
      <input className="search" type="search" aria-label="Search the activity log" placeholder="Search by name or change" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="filters" role="group" aria-label="Show">
        {types.map(([key, label]) => (
          <button key={key} type="button" className={`filter${type === key ? ' is-active' : ''}`} aria-pressed={type === key} onClick={() => setType(key)}>
            {label}
          </button>
        ))}
      </div>

      {loading && !data && <p className="muted">Loading…</p>}
      {error && <div className="card empty"><strong>{error.message}</strong></div>}
      {data && items.length === 0 && <div className="card empty"><strong>Nothing here yet</strong></div>}

      <ul className="list">
        {items.map((e) => (
          <li key={e.id} className="list-card">
            <div className="list-card__main">
              <strong>{e.summary || `${ACTION_LABELS[e.action]} ${e.entityType}`}</strong>
              <span className="muted small">
                {e.actorName || 'System'} · {new Date(e.createdAt).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })}
              </span>
              {changes(e).map((line) => <span key={line} className="small audit-change">{line}</span>)}
            </div>
          </li>
        ))}
      </ul>
      {nextBefore && <button type="button" className="btn btn--secondary btn--block" onClick={loadMore}>Show older</button>}
    </div>
  );
}
