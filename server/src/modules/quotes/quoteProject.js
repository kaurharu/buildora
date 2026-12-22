// Turns an accepted quote into a project (B3): the project, its client, its budget, stages and specification.
// It runs inside the caller's transaction, so either everything is created or nothing is.
import { recordAudit } from '../../lib/audit.js';
import { saveBudget } from '../budgets/budgets.repository.js';
import { copyStages } from '../specs/specs.service.js';
import { copySpecs } from '../specs/specTemplates.service.js';
import * as repo from './quotes.repository.js';
import { quoteNumberText } from './quoteNumber.js';

// actorUserId is who caused it: the client who accepted, or the person who pressed the button
export async function createProjectFromQuote(db, quote, actorUserId) {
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
