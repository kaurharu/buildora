// Trades on a project (CR-06). The office plans them; the project's supervisor sees who comes and when, without the money.
import { withTransaction } from '../../db/pool.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { notify, officeIds } from '../../lib/notify.js';
import { nextPage } from '../../lib/paging.js';
import { findProject } from '../projects/projects.repository.js';
import { complianceOf, problemsOf } from '../subcontractors/documents.service.js';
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
      reason: w.reason,
      sentAt: w.sent_at,
      acceptedAt: w.accepted_at,
      completedAt: w.completed_at,
    }),
  };
}

const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'work_package', ...entry });
const forAudit = (w) => ({
  trade: w.trade, subcontractor: w.sub_name, status: w.status, stage: w.stage_name, costCode: w.cost_code, scope: w.scope,
  startsOn: w.starts_on, endsOn: w.ends_on, agreedPrice: w.agreed_price, retentionPct: w.retention_pct, reason: w.reason,
});

// The terms can change only while no subcontractor is looking at them
const EDITABLE = ['not_assigned', 'in_house', 'planned', 'declined'];
function mustBeEditable(w) {
  if (w.status === 'sent') throw businessRule('JOB_SENT', 'This job was already sent. Take it back first.');
  if (!EDITABLE.includes(w.status)) throw businessRule('JOB_ACCEPTED', 'The subcontractor accepted this job, so its terms are fixed.');
}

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
    mustBeEditable(before);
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
    mustBeEditable(w);
    await repo.remove(db, auth.tenantId, id);
    await audit(db, auth, { action: 'delete', entityId: id, summary: `Removed ${w.trade} from ${w.project_name}`, before: forAudit(w) });
  });
}

// The budget heading is ours alone, so it can change at any step, also after the job was accepted
export async function setCostCode(auth, id, costCodeId) {
  await withTransaction(async (db) => {
    const before = await lockPackage(db, auth, id);
    if (costCodeId && !(await repo.costCodeUsable(db, auth.tenantId, costCodeId, before.cost_code_id))) {
      throw errors.validation({ costCodeId: 'Choose a cost code from your list' });
    }
    await repo.setCostCode(db, auth.tenantId, id, costCodeId);
    const after = await repo.find(auth.tenantId, id, db);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed the cost code of ${after.trade} on ${after.project_name}`, before: { costCode: before.cost_code }, after: { costCode: after.cost_code } });
  });
  return get(auth, id);
}

const WRONG_STEP = () => conflict('JOB_CHANGED', 'This job has changed in the meantime. Open it again to see the newest version.');

// Every step of the main contractor: where it may start, where it goes, and what the subcontractor is told
const STEPS = {
  send: { from: ['planned', 'declined'], to: 'sent', did: 'Sent', title: (w) => `New job from ${w.main}: ${w.trade}` },
  withdraw: { from: ['sent'], to: 'planned', did: 'Took back', title: (w) => `${w.main} took back the job ${w.trade}` },
  cancel: { from: ['accepted', 'working'], to: 'cancelled', did: 'Cancelled', title: (w) => `${w.main} cancelled the job ${w.trade}` },
  reopen: { from: ['complete'], to: 'working', did: 'Reopened', title: (w) => `${w.main} says ${w.trade} is not finished yet` },
};

async function checkReadyToSend(db, auth, w) {
  if (!w.scope || !w.agreed_price) throw businessRule('JOB_INCOMPLETE', 'Fill in the scope of work and the agreed price before you send this job.');
  const sub = await repo.findSub(db, auth.tenantId, w.sub_tenant_id);
  if (sub.status !== 'active') throw businessRule('SUBCONTRACTOR_EXPIRED', `You expired ${sub.business_name}, so you can't give them new work.`);
  if (sub.account_status !== 'active') throw businessRule('SUBCONTRACTOR_NOT_ACTIVE', `The Buildora account of ${sub.business_name} is not active, so they can't see this job yet.`);
  const documents = await complianceOf(auth.tenantId, w.sub_tenant_id, db);
  if (documents.ok) return;
  const why = documents.shared ? `${problemsOf(documents).join('. ')}.` : 'They have not shared their documents with you. Ask for them first.';
  throw businessRule('DOCUMENTS_NEEDED', `${sub.business_name} can't get this job yet. ${why}`);
}

export async function step(auth, id, name, { reason = null } = {}) {
  const s = STEPS[name];
  await withTransaction(async (db) => {
    const before = await lockPackage(db, auth, id);
    if (!s.from.includes(before.status)) throw WRONG_STEP();
    if (name === 'cancel' && (await repo.hasOpenClaim(db, id))) throw businessRule('CLAIM_OPEN', 'A progress claim is waiting for your answer. Answer it before you cancel this job.');
    if (name === 'send') await checkReadyToSend(db, auth, before);
    await repo.setStatus(db, id, { status: s.to, reason, userId: auth.userId });
    const after = await repo.find(auth.tenantId, id, db);
    const { rows: [main] } = await db.query('SELECT business_name FROM tenants WHERE id = $1', [auth.tenantId]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `${s.did} ${after.trade} on ${after.project_name} (${after.sub_name})`, before: forAudit(before), after: forAudit(after) });
    await notify(db, {
      tenantId: after.sub_tenant_id, userIds: await officeIds(db, after.sub_tenant_id, 'jobs-for-others'), kind: 'work_package',
      title: s.title({ main: main.business_name, trade: after.trade }), body: reason || after.project_name,
      link: name === 'withdraw' ? '/jobs-for-others' : `/jobs-for-others/${id}`, // after taking it back they cannot open it
    });
  });
  return get(auth, id);
}

// ---- The subcontractor's side: jobs for other contractors ----
const GROUPS = { new: ['sent'], active: ['accepted', 'working'], finished: ['complete', 'declined', 'cancelled'] };

const jobView = (w) => ({
  id: w.id, status: w.status, reason: w.reason, trade: w.trade, stage: w.stage_name, scope: w.scope, startsOn: w.starts_on, endsOn: w.ends_on,
  agreedPrice: w.agreed_price, retentionPct: w.retention_pct, sentAt: w.sent_at, acceptedAt: w.accepted_at, completedAt: w.completed_at,
  contractor: { id: w.tenant_id, businessName: w.main_name, contactName: w.contact_name, contactEmail: w.contact_email },
  project: { name: w.project_name, closed: w.project_status === 'closed', address: [w.street, w.suburb, w.state, w.postcode].filter(Boolean).join(', ') || null },
});

export async function listJobs(auth, group, page) {
  const { rows, hasMore } = nextPage(await repo.listJobs(auth.tenantId, Object.hasOwn(GROUPS, group) ? GROUPS[group] : GROUPS.new, page), page.limit);
  return { items: rows.map(jobView), hasMore };
}

export async function getJob(auth, id) {
  const w = await repo.findJob(auth.tenantId, id);
  if (!w) throw errors.notFound('Job');
  // Only before the work starts: that is when the gate can still close
  const gated = ['sent', 'accepted'].includes(w.status);
  return { ...jobView(w), documentsOk: gated ? (await complianceOf(w.tenant_id, auth.tenantId)).ok : null };
}

const JOB_STEPS = {
  accept: { from: 'sent', to: 'accepted', did: 'accepted' },
  decline: { from: 'sent', to: 'declined', did: 'declined' },
  start: { from: 'accepted', to: 'working', did: 'started' },
  complete: { from: 'working', to: 'complete', did: 'finished' },
};

async function checkOwnDocuments(db, auth, w) {
  const documents = await complianceOf(w.tenant_id, auth.tenantId, db);
  if (documents.ok) return;
  const why = documents.good ? `Share your documents with ${w.main_name} first.` : `${problemsOf(documents).join('. ')}.`;
  throw businessRule('DOCUMENTS_NEEDED', `${why} ${w.main_name} needs this before you can work.`);
}

export async function jobStep(auth, id, name, { reason = null, sentAt } = {}) {
  const s = JOB_STEPS[name];
  await withTransaction(async (db) => {
    const w = await repo.findJob(auth.tenantId, id, db, { lock: true });
    if (!w) throw errors.notFound('Job');
    if (w.project_status === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed and read-only.');
    // A job that was taken back, changed and sent again has a new sent_at: nobody can accept a price they did not see
    if (w.status !== s.from || (sentAt && new Date(sentAt).getTime() !== w.sent_at.getTime())) throw WRONG_STEP();
    // Checked again at each step: insurance can expire between accepting and starting (H1)
    if (['accept', 'start'].includes(name)) await checkOwnDocuments(db, auth, w);
    await repo.setStatus(db, id, { status: s.to, reason, userId: auth.userId });
    const { rows: [sub] } = await db.query('SELECT business_name FROM tenants WHERE id = $1', [auth.tenantId]);
    // Both businesses find it in their own activity log
    const entry = { action: 'update', entityId: id, before: { status: w.status }, after: { status: s.to, reason } };
    await audit(db, auth, { ...entry, summary: `${s.did[0].toUpperCase()}${s.did.slice(1)} ${w.trade} on ${w.project_name} for ${w.main_name}` });
    await audit(db, auth, { ...entry, tenantId: w.tenant_id, summary: `${sub.business_name} ${s.did} ${w.trade} on ${w.project_name}` });
    await notify(db, {
      tenantId: w.tenant_id, userIds: await officeIds(db, w.tenant_id, 'subcontractors'), kind: 'work_package',
      title: `${sub.business_name} ${s.did} ${w.trade}`, body: reason || w.project_name, link: `/work-packages/${id}`,
    });
  });
  return getJob(auth, id);
}
