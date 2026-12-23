// Reports (1.12): the money and progress of all projects side by side. Tap one to see its cost codes.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { money } from '../materials/money.js';
import { HealthChip } from '../projects/HealthBar.jsx';

const share = (amount, target) => (Number(target) > 0 ? Math.round((amount * 100) / target) : null);

function MoneyBar({ project: p }) {
  const committed = share(p.committed, p.target);
  const actual = share(p.actual, p.target);
  if (committed === null) return null;
  return (
    <>
      <div className={`money-bar${p.over ? ' money-bar--over' : ''}`} role="img" aria-label={`${committed}% of the target committed, ${actual}% actual`}>
        <div className="money-bar__committed" style={{ width: `${Math.min(committed, 100)}%` }} />
        <div className="money-bar__actual" style={{ width: `${Math.min(actual, 100)}%` }} />
      </div>
      <p className="muted small">{committed}% of the target is committed, {actual}% is actual.</p>
    </>
  );
}

function ProjectReport({ project: p }) {
  return (
    <li className="card report-card">
      <div className="project-card__head">
        <h2 className="card__title">{p.name}</h2>
        {p.over && <span className="status-chip status-chip--suspended">Over</span>}
      </div>
      <p className="muted small">{p.progressPct}% complete <HealthChip health={p.health} /></p>
      <MoneyBar project={p} />
      <dl className="details order-sums">
        <dt>Target</dt><dd>{p.target === null ? 'No budget yet' : money(p.target)}</dd>
        <dt>Committed</dt><dd>{money(p.committed)}</dd>
        <dt>Actual</dt><dd>{money(p.actual)}</dd>
        {p.contractPrice !== null && <><dt>Contract price</dt><dd>{money(p.contractPrice)}</dd></>}
        <dt>Invoiced</dt><dd>{money(p.invoiced)}</dd>
        <dt>Paid by client</dt><dd>{money(p.paid)}</dd>
        {Number(p.overdue) > 0 && <><dt>Overdue</dt><dd className="warn-text">{money(p.overdue)}</dd></>}
      </dl>
      {p.over && <p className="warn-text small">Committed costs are {money(p.committed - p.target)} over the target.</p>}
      {p.unpricedOrders > 0 && <p className="warn-text small">{p.unpricedOrders} {p.unpricedOrders === 1 ? 'order has' : 'orders have'} items without a price, so the real cost is higher.</p>}
      <Link to={`/budgets?project=${p.id}`}>See the cost codes</Link>
    </li>
  );
}

export default function ReportsPage() {
  const [closed, setClosed] = useState(false);
  const { data, error } = useLoad(() => api(`/api/v1/reports/projects${closed ? '?closed=1' : ''}`), [closed]);
  const totals = data?.totals;
  return (
    <div className="screen">
      <h1>Reports</h1>
      <div className="filters" role="group" aria-label="Show">
        {[[false, 'Open projects'], [true, 'With closed ones']].map(([key, label]) => (
          <button key={label} type="button" className={`filter${closed === key ? ' is-active' : ''}`} aria-pressed={closed === key} onClick={() => setClosed(key)}>{label}</button>
        ))}
      </div>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data?.items.length === 0 && (
        <div className="card empty"><strong>No projects yet</strong><p className="muted">The report fills itself in once you have projects.</p></div>
      )}
      {data?.items.length > 0 && (
        <>
          <div className="budget-stats">
            {[['Target', totals.target], ['Committed', totals.committed], ['Actual', totals.actual], ['Contract price', totals.contractPrice], ['Invoiced', totals.invoiced], ['Paid by clients', totals.paid]].map(([label, value]) => (
              <div key={label} className="budget-stat"><strong>{money(value)}</strong><span>{label}</span></div>
            ))}
          </div>
          <p className="muted small">
            Committed: orders sent to suppliers and jobs accepted by subcontractors. Actual: orders already delivered and progress claims you approved. All amounts are without GST and include approved variations.
            {data.withoutBudget > 0 && ` ${data.withoutBudget} ${data.withoutBudget === 1 ? 'project has' : 'projects have'} no budget yet, so the target leaves ${data.withoutBudget === 1 ? 'it' : 'them'} out.`}
          </p>
          <ul className="list report-grid">{data.items.map((p) => <ProjectReport key={p.id} project={p} />)}</ul>
        </>
      )}
    </div>
  );
}
