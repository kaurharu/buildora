// Trades on a project (CR-06). The office plans them; the project's supervisor sees who comes and when, without the money.
import { withTransaction } from '../../db/pool.js';
import { businessRule, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { findProject } from '../projects/projects.repository.js';
import * as repo from './workPackages.repository.js';

export function packageView(w, { withMoney = true } = {}) {
  return {
    id: w.id,
    project: { id: w.project_id, name: w.project_name, status: w.project_status },
    trade: { id: w.trade_category_id, name: w.trade },
    status: w.status,
    subcontractor: w.sub_tenant_id ? { id: w.sub_tenant_id, businessName: w.sub_name } : null,
    stage: w.stage_id ? { id: w.stage_id, name: w.stage_name } : null,
    scope: w.scope,
    startsOn: w.starts_on,
    endsOn: w.ends_on,
    ...(withMoney && {
      costCode: w.cost_code_id ? { id: w.cost_code_id, name: `${w.cost_code} ${w.cost_code_name}` } : null,
      agreedPrice: w.agreed_price,
      retentionPct: w.retention_pct,
    }),
  };
}

const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'work_package', ...entry });
const forAudit = (w) => ({
  trade: w.trade, subcontractor: w.sub_name, status: w.status, stage: w.stage_name, costCode: w.cost_code, scope: w.scope,
  startsOn: w.starts_on, endsOn: w.ends_on, agreedPrice: w.agreed_price, retentionPct: w.retention_pct,
});

export async function list(auth, projectId) {
  if (!(await findProject(auth, projectId))) throw errors.notFound('Project'); // a supervisor finds only assigned projects
  const rows = await repo.listForProject(auth.tenantId, projectId);
  return { items: rows.map((w) => packageView(w, { withMoney: auth.role !== 'supervisor' })) };
}

export async function get(auth, id) {
  const w = await repo.find(auth.tenantId, id);
  if (!w) throw errors.notFound('Trade');
  return packageView(w);
}

async function openProject(db, auth, projectId) {
  const project = await repo.lockProject(db, auth.tenantId, projectId);
  if (!project) throw errors.notFound('Project');
  if (project.status === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed and read-only.');
}

async function check(db, auth, projectId, input, before = {}) {
  const wrong = {};
  if (!(await repo.tradeUsable(db, input.tradeId, before.trade_category_id ?? null))) wrong.tradeId = 'Choose a trade from the list';
  if (input.subcontractorId && !(await repo.subUsable(db, auth.tenantId, input.subcontractorId, before.sub_tenant_id ?? null))) {
    wrong.subcontractorId = 'Choose an active subcontractor from your list';
  }
  if (input.stageId && !(await repo.stageUsable(db, auth.tenantId, projectId, input.stageId))) wrong.stageId = 'Choose a stage of this project';
  if (input.costCodeId && !(await repo.costCodeUsable(db, auth.tenantId, input.costCodeId, before.cost_code_id ?? null))) wrong.costCodeId = 'Choose a cost code from your list';
  if (Object.keys(wrong).length) throw errors.validation(wrong);
}

const statusOf = (input) => (input.inHouse ? 'in_house' : input.subcontractorId ? 'planned' : 'not_assigned');

export async function create(auth, projectId, input) {
  const id = await withTransaction(async (db) => {
    await openProject(db, auth, projectId);
    await check(db, auth, projectId, input);
    const newId = await repo.insert(db, auth, projectId, { ...input, status: statusOf(input) });
    const w = await repo.find(auth.tenantId, newId, db);
    await audit(db, auth, { action: 'create', entityId: newId, summary: `Added ${w.trade} to ${w.project_name}`, after: forAudit(w) });
    return newId;
  });
  return get(auth, id);
}

async function lockPackage(db, auth, id) {
  const w = await repo.find(auth.tenantId, id, db, { lock: true });
  if (!w) throw errors.notFound('Trade');
  await openProject(db, auth, w.project_id);
  return w;
}

export async function update(auth, id, input) {
  await withTransaction(async (db) => {
    const before = await lockPackage(db, auth, id);
    await check(db, auth, before.project_id, input, before);
    await repo.update(db, auth.tenantId, id, { ...input, status: statusOf(input) });
    const after = await repo.find(auth.tenantId, id, db);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed ${after.trade} on ${after.project_name}`, before: forAudit(before), after: forAudit(after) });
  });
  return get(auth, id);
}

export async function remove(auth, id) {
  await withTransaction(async (db) => {
    const w = await lockPackage(db, auth, id);
    await repo.remove(db, auth.tenantId, id);
    await audit(db, auth, { action: 'delete', entityId: id, summary: `Removed ${w.trade} from ${w.project_name}`, before: forAudit(w) });
  });
}
