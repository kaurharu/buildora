// What an accepted quote does. New work becomes a project (B3): the project, its client, its budget, stages and specification.
// A quote for a project that exists goes into that project instead.
// It runs inside the caller's transaction, so either everything is created or nothing is.
import { recordAudit } from '../../lib/audit.js';
import { businessRule } from '../../lib/errors.js';
import { findBudget, saveBudget } from '../budgets/budgets.repository.js';
import { copyStages } from '../specs/specs.service.js';
import { copySpecs } from '../specs/specTemplates.service.js';
import * as repo from './quotes.repository.js';
import { quoteNumberText } from './quoteNumber.js';

// Extra work is added to the budget. A quote that is the main price becomes the budget, and the contingency stays.
async function addToProject(db, quote, actorUserId) {
  const { tenant_id: tenantId, id, for_project_id: projectId } = quote;
  const by = { tenantId, userId: quote.created_by };
  const project = await repo.lockProjectOf(db, tenantId, projectId, quote.client_id);
  if (project.status === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed, so the quote cannot be accepted. Please contact your builder.');

  const before = await findBudget(tenantId, projectId, db);
  const amounts = { targetAmount: quote.cost_total, contractPrice: quote.subtotal, lines: await repo.costPerCode(db, tenantId, id) };
  if (before && !quote.replaces_budget) await repo.addToBudget(db, tenantId, projectId, amounts);
  else await saveBudget(db, by, projectId, { ...amounts, contingencyPct: before?.contingency_pct ?? 0 });
  if (quote.stage_template_id) await copyStages(db, by, projectId, quote.stage_template_id);
  if (quote.spec_template_id) await copySpecs(db, by, projectId, quote.spec_template_id);
  await repo.setProject(db, tenantId, id, projectId);

  const number = quoteNumberText(quote.quote_number);
  const entry = { tenantId, actorUserId, entityId: projectId };
  const facts = (b) => b && { target: b.target_amount, contractPrice: b.contract_price };
  await recordAudit(db, { ...entry, action: before ? 'update' : 'create', entityType: 'budget', summary: `${before && !quote.replaces_budget ? 'Added' : 'Set the budget from'} quote ${number} ${before && !quote.replaces_budget ? 'to the budget of' : 'on'} ${project.name}`,
    before: facts(before), after: facts(await findBudget(tenantId, projectId, db)) });
  if (quote.own_dates && quote.target_end_date > project.target_end_date) {
    await repo.setProjectEnd(db, tenantId, projectId, quote.target_end_date);
    await recordAudit(db, { ...entry, action: 'update', entityType: 'project', summary: `Moved the end date of ${project.name} for quote ${number}`,
      before: { targetEndDate: project.target_end_date }, after: { targetEndDate: quote.target_end_date } });
  }
  return projectId;
}

export const settleQuote = (db, quote, actorUserId) => (quote.for_project_id ? addToProject : createProjectFromQuote)(db, quote, actorUserId);

// actorUserId is who caused it: the client who accepted, or the person who pressed the button
async function createProjectFromQuote(db, quote, actorUserId) {
  const { tenant_id: tenantId, id, title } = quote;
  const by = { tenantId, userId: quote.created_by };
  const projectId = await repo.insertProject(db, quote);

  // Your costs become the target, the client's price without GST becomes the contract price
  await saveBudget(db, by, projectId, {
    targetAmount: quote.cost_total, contractPrice: quote.subtotal, contingencyPct: 0, lines: await repo.costPerCode(db, tenantId, id),
  });
  if (quote.stage_template_id) await copyStages(db, by, projectId, quote.stage_template_id);
  if (quote.spec_template_id) await copySpecs(db, by, projectId, quote.spec_template_id);
  await repo.setProject(db, tenantId, id, projectId);

  const from = `from quote ${quoteNumberText(quote.quote_number)}`;
  const entry = { tenantId, actorUserId, action: 'create', entityId: projectId };
  await recordAudit(db, { ...entry, entityType: 'project', summary: `Created project ${title} ${from}`, after: { name: title, startDate: quote.start_date, targetEndDate: quote.target_end_date } });
  await recordAudit(db, { ...entry, entityType: 'budget', summary: `Set the budget of ${title} ${from}`, after: { target: quote.cost_total, contractPrice: quote.subtotal } });
  return projectId;
}
