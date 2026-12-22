// Budgets (1.11, CR-07): always one project, chosen at the top. ?project= keeps the choice in the address.
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { money } from '../materials/money.js';

function Budget({ projectId }) {
  const { data, error, loading } = useLoad(() => api(`/api/v1/projects/${projectId}/budget`), [projectId]);
  if (error) return <p className="field__error">{error.message}</p>;
  if (loading || !data) return <p className="muted">Loading…</p>;
  const { project, budget } = data;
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
  const loss = budget.expectedProfit !== null && Number(budget.expectedProfit) < 0;
  return (
    <>
      <div className="budget-stats">
        <div className="budget-stat"><strong>{money(budget.targetAmount)}</strong><span>Target</span></div>
        {budget.contractPrice !== null && <div className="budget-stat"><strong>{money(budget.contractPrice)}</strong><span>Contract price</span></div>}
        {budget.contractPrice !== null && (
          <div className={`budget-stat${loss ? ' budget-stat--bad' : ' budget-stat--good'}`}>
            <strong>{money(Math.abs(budget.expectedProfit))}</strong><span>{loss ? 'Expected loss' : 'Expected profit'}</span>
          </div>
        )}
      </div>
      <p className="muted small">
        All amounts are without GST.
        {budget.contingencyPct > 0 && ` ${money(budget.contingencyAmount)} (${budget.contingencyPct}%) is kept for surprises, on top of the target.`}
      </p>
      <section className="card">
        <h2 className="card__title">Cost codes</h2>
        {budget.lines.length === 0 && <p className="muted">Not split yet. Edit the budget to share the target between your cost codes.</p>}
        <ul className="sample-list">
          {budget.lines.map((l) => (
            <li key={l.costCodeId} className="sample-list__row"><span><strong>{l.code}</strong> {l.name}</span><span>{money(l.targetAmount)}</span></li>
          ))}
          {Number(budget.unsplitAmount) > 0 && (
            <li className="sample-list__row muted"><span>Not split yet</span><span>{money(budget.unsplitAmount)}</span></li>
          )}
        </ul>
      </section>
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
