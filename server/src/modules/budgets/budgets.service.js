import { businessRule, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { withTransaction } from '../../db/pool.js';
import { findProject } from '../projects/projects.repository.js';
import * as repo from './budgets.repository.js';

const cents = (text) => Math.round(Number(text) * 100);
const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });

// The original budget as it was typed, and what it became with the approved variations
function budgetView(b, lines, variations) {
  if (!b) return null;
  const plus = (amount, key) => (amount === null ? null : total([{ x: amount }, ...variations.map((v) => ({ x: v[key] }))], 'x'));
  return {
    targetAmount: b.target_amount,
    contractPrice: b.contract_price,
    contingencyPct: b.contingency_pct,
    contingencyAmount: b.contingency_amount,
    revisedTarget: plus(b.target_amount, 'cost'),
    revisedContractPrice: plus(b.contract_price, 'price'),
    // Null until there is a contract price
    expectedProfit: plus(b.expected_profit, 'profit'),
    splitAmount: b.split_amount,
    unsplitAmount: b.unsplit_amount,
    updatedAt: b.updated_at,
    lines: lines.map((l) => ({ costCodeId: l.cost_code_id, code: l.code, name: l.name, targetAmount: l.target_amount })),
  };
}

// Whole cents, so adding up the cost codes gives exactly the total
const total = (rows, key) => (rows.reduce((sum, r) => sum + cents(r[key]), 0) / 100).toFixed(2);

function variationsView(rows) {
  return {
    count: rows.reduce((sum, r) => sum + r.count, 0),
    costAmount: total(rows, 'cost'),
    priceAmount: total(rows, 'price'),
    lines: rows.map((r) => ({ costCodeId: r.cost_code_id, code: r.code, name: r.name, cost: r.cost })),
  };
}

function costsView(rows) {
  return {
    committedAmount: total(rows, 'committed'),
    actualAmount: total(rows, 'actual'),
    claimedAmount: total(rows, 'claimed'), // the part that is expense claims
    unpricedOrders: rows.reduce((sum, r) => sum + r.unpriced_orders, 0),
    // costCodeId is null for orders, subcontractors' jobs and claims without a cost code
    lines: rows.map((r) => ({ costCodeId: r.cost_code_id, code: r.code, name: r.name, committed: r.committed, actual: r.actual, orderCount: r.order_count, claimCount: r.claim_count, packageCount: r.package_count, hireCount: r.hire_count })),
  };
}

// budget is null when the project has none yet
export async function get(auth, projectId) {
  const project = await findProject(auth, projectId);
  if (!project) throw errors.notFound('Project');
  const [budget, lines, costs, variations] = await Promise.all([
    repo.findBudget(auth.tenantId, projectId), repo.findLines(auth.tenantId, projectId), repo.findCosts(auth.tenantId, projectId),
    repo.findVariations(auth.tenantId, projectId),
  ]);
  return {
    project: { id: project.id, name: project.name, status: project.status },
    budget: budgetView(budget, lines, variations.map((v) => ({ ...v, profit: v.price - v.cost }))),
    costs: costsView(costs),
    variations: variationsView(variations),
  };
}

const forAudit = (b, lines) => b && {
  target: b.target_amount, contractPrice: b.contract_price, contingencyPct: b.contingency_pct,
  split: lines.map((l) => `${l.code} ${l.name} ${l.target_amount}`).join(', '),
};

export async function save(auth, projectId, input) {
  const lines = input.lines.filter((l) => Number(l.targetAmount) > 0);
  const over = lines.reduce((sum, l) => sum + cents(l.targetAmount), 0) - cents(input.targetAmount);
  if (over > 0) {
    throw errors.validation({ targetAmount: `The cost codes add up to ${AUD.format(over / 100)} more than this. Raise the target or lower a cost code.` });
  }
  await withTransaction(async (db) => {
    const project = await repo.lockProject(db, auth.tenantId, projectId);
    if (!project) throw errors.notFound('Project');
    if (project.status === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed and read-only.');
    const usable = await repo.findUsableCodes(db, auth.tenantId, projectId, lines.map((l) => l.costCodeId));
    if (usable.size !== lines.length) throw errors.validation({ lines: 'One of the cost codes is no longer in your list. Refresh and try again.' });

    const facts = async () => forAudit(await repo.findBudget(auth.tenantId, projectId, db), await repo.findLines(auth.tenantId, projectId, db));
    const before = await facts();
    await repo.saveBudget(db, auth, projectId, { ...input, lines });
    await recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'budget', entityId: projectId,
      action: before ? 'update' : 'create', summary: `${before ? 'Changed' : 'Set'} the budget of ${project.name}`, before, after: await facts() });
  });
  return get(auth, projectId);
}
