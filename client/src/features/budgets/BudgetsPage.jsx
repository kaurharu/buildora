// Budgets (1.11, CR-07): always one project, chosen at the top. ?project= keeps the choice in the address.
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { money } from '../materials/money.js';

const ordersText = (n) => `${n} ${n === 1 ? 'order' : 'orders'}`;

// Over: more was ordered than planned, even if it has not arrived yet, so there is still time to act
function stateOf({ target, committed, actual }) {
  if (!target) return ['pending', 'No target'];
  if (Number(committed) > Number(target)) return ['suspended', 'Over'];
  if (Number(committed) === 0) return null;
  return Number(actual) === 0 ? ['pending', 'Committed'] : ['active', 'On budget'];
}

// One row per cost code that has a target, an approved variation, an order, or several of them
function compare(budget, costs, variations) {
  const rows = new Map(budget.lines.map((l) => [l.costCodeId, { id: l.costCodeId, code: l.code, name: l.name, target: l.targetAmount, committed: '0', actual: '0' }]));
  for (const v of variations.lines) {
    if (v.costCodeId === null) continue;
    const row = rows.get(v.costCodeId) || { id: v.costCodeId, code: v.code, name: v.name, target: '0', committed: '0', actual: '0' };
    rows.set(v.costCodeId, { ...row, target: String((Math.round(row.target * 100) + Math.round(v.cost * 100)) / 100) });
  }
  for (const c of costs.lines) {
    if (c.costCodeId === null) continue;
    rows.set(c.costCodeId, { id: c.costCodeId, code: c.code, name: c.name, target: null, ...rows.get(c.costCodeId), committed: c.committed, actual: c.actual });
  }
  return [...rows.values()]
    .sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }))
    .map((r) => ({ ...r, state: stateOf(r) }));
}

function Budget({ projectId }) {
  const { data, error, loading } = useLoad(() => api(`/api/v1/projects/${projectId}/budget`), [projectId]);
  if (error) return <p className="field__error">{error.message}</p>;
  if (loading || !data) return <p className="muted">Loading…</p>;
  const { project, budget, costs, variations } = data;
  const editable = project.status !== 'closed';
  const editPath = `/projects/${projectId}/budget/edit`;

  if (!budget) {
    return (
      <div className="card empty">
        <strong>No budget yet</strong>
        <p className="muted">Set what you plan to spend on {project.name}, then split it by cost code.</p>
        {editable && <Link className="btn btn--primary" to={editPath}>Set budget</Link>}
      </div>
    );
  }
  const uncoded = costs.lines.find((l) => l.costCodeId === null);
  const loss = budget.expectedProfit !== null && Number(budget.expectedProfit) < 0;
  const rows = compare(budget, costs, variations);
  const uncodedVariations = variations.lines.find((l) => l.costCodeId === null);
  return (
    <>
      <div className="budget-stats">
        <div className="budget-stat"><strong>{money(budget.revisedTarget)}</strong><span>Target</span></div>
        <div className="budget-stat"><strong>{money(costs.committedAmount)}</strong><span>Committed</span></div>
        <div className="budget-stat"><strong>{money(costs.actualAmount)}</strong><span>Actual</span></div>
        {budget.contractPrice !== null && <div className="budget-stat"><strong>{money(budget.revisedContractPrice)}</strong><span>Contract price</span></div>}
        {budget.contractPrice !== null && (
          <div className={`budget-stat${loss ? ' budget-stat--bad' : ' budget-stat--good'}`}>
            <strong>{money(Math.abs(budget.expectedProfit))}</strong><span>{loss ? 'Expected loss' : 'Expected profit'}</span>
          </div>
        )}
      </div>
      <p className="muted small">
        Committed: orders sent to suppliers, jobs accepted by subcontractors and booked hires. Actual: orders already delivered, progress claims you approved and hire days until today. Approved expense claims count in both. All amounts are without GST.
        {budget.contingencyPct > 0 && ` ${money(budget.contingencyAmount)} (${budget.contingencyPct}%) is kept for surprises, on top of the target.`}
      </p>
      {Number(costs.claimedAmount) > 0 && <p className="muted small">{money(costs.claimedAmount)} of the actual cost is <Link to="/payments">expense claims</Link>.</p>}
      {variations.count > 0 && (
        <div className="info-box"><p>
          Target and contract price include {variations.count} approved <Link to="/variations">{variations.count === 1 ? 'variation' : 'variations'}</Link>: {money(variations.costAmount)} more cost, {money(variations.priceAmount)} more from the client.
        </p></div>
      )}
      <section className="card">
        <h2 className="card__title">Cost codes</h2>
        {rows.length === 0 && <p className="muted">Not split yet. Edit the budget to share the target between your cost codes.</p>}
        <ul className="sample-list">
          {rows.map((r) => (
            <li key={r.id} className="sample-list__row">
              <div>
                <span><strong>{r.code}</strong> <span>{r.name}</span></span>
                <span className="muted small">{[r.target && `Target ${money(r.target)}`, `Committed ${money(r.committed)}`, `Actual ${money(r.actual)}`].filter(Boolean).join(' · ')}</span>
              </div>
              <div className="budget-state">
                {r.target && <strong>{Math.round((r.actual * 100) / r.target)}%</strong>}
                {r.state && <span className={`status-chip status-chip--${r.state[0]}`}>{r.state[1]}</span>}
              </div>
            </li>
          ))}
          {uncodedVariations && (
            <li className="sample-list__row muted"><span>Variations without a cost code</span><span>{money(uncodedVariations.cost)}</span></li>
          )}
          {Number(budget.unsplitAmount) > 0 && (
            <li className="sample-list__row muted"><span>Not split yet</span><span>{money(budget.unsplitAmount)}</span></li>
          )}
        </ul>
      </section>
      {uncoded?.claimCount > 0 && (
        <p className="warn-text small">{uncoded.claimCount === 1 ? '1 expense claim has' : `${uncoded.claimCount} expense claims have`} no cost code. Choose one in <Link to="/payments">Expenses and payments</Link>.</p>
      )}
      {uncoded?.orderCount > 0 && (
        <p className="warn-text small">
          {ordersText(uncoded.orderCount)} {!uncoded.claimCount && !uncoded.packageCount && !uncoded.hireCount && `(${money(uncoded.committed)}) `}{uncoded.orderCount === 1 ? 'has' : 'have'} no cost code. Open {uncoded.orderCount === 1 ? 'it' : 'them'} in <Link to="/orders">Orders</Link> to choose one.
        </p>
      )}
      {uncoded?.packageCount > 0 && (
        <p className="warn-text small">
          {uncoded.packageCount === 1 ? '1 subcontractor job has' : `${uncoded.packageCount} subcontractor jobs have`} no cost code. Choose one in the project&apos;s <Link to={`/projects/${projectId}?tab=subcontractors`}>Subcontractors tab</Link>.
        </p>
      )}
      {uncoded?.hireCount > 0 && (
        <p className="warn-text small">{uncoded.hireCount === 1 ? '1 hire has' : `${uncoded.hireCount} hires have`} no cost code. Choose one in <Link to="/hires">Hire</Link>.</p>
      )}
      {costs.unpricedOrders > 0 && (
        <p className="warn-text small">{ordersText(costs.unpricedOrders)} {costs.unpricedOrders === 1 ? 'has' : 'have'} items without a price, so the real cost is higher.</p>
      )}
      {editable && <Link className="btn btn--secondary" to={editPath}>Edit budget</Link>}
    </>
  );
}

export default function BudgetsPage() {
  const [search, setSearch] = useSearchParams();
  const { data, error } = useLoad(() => api('/api/v1/projects'), []);
  const projects = data?.items;
  const chosen = projects?.find((p) => p.id === search.get('project')) || projects?.[0];

  return (
    <div className="screen narrow">
      <h1>Budgets</h1>
      {!projects && !error && <p className="muted">Loading…</p>}
      {error && <p className="field__error">{error.message}</p>}
      {projects?.length === 0 && (
        <div className="card empty"><strong>No projects yet</strong><Link className="btn btn--primary" to="/projects/new">Create a project</Link></div>
      )}
      {chosen && (
        <>
          <div className="field">
            <label htmlFor="budget-project">Project</label>
            <select id="budget-project" className="select select--block" value={chosen.id} onChange={(e) => setSearch({ project: e.target.value }, { replace: true })}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <Budget key={chosen.id} projectId={chosen.id} />
        </>
      )}
    </div>
  );
}
