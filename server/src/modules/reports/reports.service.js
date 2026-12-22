// Budget against committed and actual, with progress, for all projects side by side (1.12, 6.6)
import { todayLocal } from '../../lib/dates.js';
import { list as listProjects } from '../projects/projects.service.js';
import * as repo from './reports.repository.js';

const cents = (text) => Math.round(Number(text) * 100);
const SUMS = ['target', 'contractPrice', 'committed', 'actual', 'invoiced', 'paid', 'overdue'];

// Projects over their target come first: they are the ones that need a decision
const isOver = (p) => p.target !== null && cents(p.committed) > cents(p.target);

// closed: false leaves out the projects that are finished and closed
export async function projects(auth, { closed }) {
  const [{ items: all }, money] = await Promise.all([listProjects(auth), repo.projectMoney(auth.tenantId, todayLocal())]);
  const byId = new Map(money.map((m) => [m.id, m]));
  const items = all
    .filter((p) => (closed || p.status !== 'closed') && byId.has(p.id))
    .map((p) => {
      const m = byId.get(p.id);
      const row = {
        id: p.id, name: p.name, status: p.status, progressPct: p.progressPct, health: p.health,
        target: m.target, contractPrice: m.contract_price, // null without a budget
        committed: m.committed, actual: m.actual, unpricedOrders: m.unpriced_orders, invoiced: m.invoiced, paid: m.paid, overdue: m.overdue,
      };
      return { ...row, over: isOver(row) };
    })
    .sort((a, b) => b.over - a.over || a.name.localeCompare(b.name));
  // Whole cents, so the totals match the projects exactly
  const totals = Object.fromEntries(SUMS.map((key) => [key, (items.reduce((sum, p) => sum + cents(p[key] ?? 0), 0) / 100).toFixed(2)]));
  return { items, totals, withoutBudget: items.filter((p) => p.target === null).length };
}
