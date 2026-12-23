// The timeline of a project (1.10): plan the stages, move one, and see which ones decide the last day
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { todayLocal } from '../../lib/dates.js';
import { businessRule, errors } from '../../lib/errors.js';
import { findProject } from '../projects/projects.repository.js';
import { firstPlan, inOrder, pushLater, withSpareDays } from './plan.js';

async function load(auth, projectId) {
  const project = await findProject(auth, projectId); // a supervisor finds only their own projects
  if (!project) throw errors.notFound('Project');
  return project;
}

async function findStages(db, auth, projectId) {
  const { rows } = await db.query(
    `SELECT s.id, s.name, s.starts_on AS "startsOn", s.ends_on AS "endsOn", s.jobs_total AS "jobsTotal", s.progress_pct AS "progressPct",
            ARRAY(SELECT l.after_id FROM stage_links l WHERE l.stage_id = s.id ORDER BY l.after_id) AS "afterIds"
       FROM stages s WHERE s.tenant_id = $1 AND s.project_id = $2 ORDER BY s.sort_order`, [auth.tenantId, projectId]);
  return rows;
}

export async function get(auth, projectId) {
  const project = await load(auth, projectId);
  const stages = await findStages({ query }, auth, projectId);
  const { finish, spare } = withSpareDays(inOrder(stages) ?? stages);
  return {
    today: todayLocal(),
    project: { id: project.id, name: project.name, startDate: project.start_date, targetEndDate: project.target_end_date },
    canEdit: project.status !== 'closed',
    finish,
    stages: stages.map(({ jobsTotal, ...s }) => ({ ...s, spareDays: spare.get(s.id) ?? null })),
  };
}

// One change at a time for each project, so two people who drag together cannot mix their plans
async function change(auth, projectId, work) {
  const project = await load(auth, projectId);
  return withTransaction(async (db) => {
    const { rows: [{ status }] } = await db.query('SELECT status FROM projects WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [auth.tenantId, projectId]);
    if (status === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed and read-only.');
    return work(db, project, await findStages(db, auth, projectId));
  });
}

async function save(db, auth, before, after) {
  const old = new Map(before.map((s) => [s.id, s]));
  const moved = after.filter((s) => s.startsOn !== old.get(s.id).startsOn || s.endsOn !== old.get(s.id).endsOn);
  for (const s of moved) await db.query('UPDATE stages SET starts_on = $3, ends_on = $4 WHERE tenant_id = $1 AND id = $2', [auth.tenantId, s.id, s.startsOn, s.endsOn]);
  return moved;
}
const saveLinks = (db, auth, stageId, afterIds) => db.query(
  'INSERT INTO stage_links (tenant_id, stage_id, after_id) SELECT $1, $2, unnest($3::uuid[])', [auth.tenantId, stageId, afterIds]);

export async function planStage(auth, stageId, input) {
  const { rows: [found] } = await query('SELECT project_id FROM stages WHERE tenant_id = $1 AND id = $2', [auth.tenantId, stageId]);
  if (!found) throw errors.notFound('Stage');
  const result = await change(auth, found.project_id, async (db, project, stages) => {
    const old = stages.find((s) => s.id === stageId);
    if (!old) throw errors.notFound('Stage');
    if (!input.afterIds.every((id) => id !== stageId && stages.some((s) => s.id === id))) throw errors.validation({ afterIds: 'Choose other stages of this project' });
    const sorted = inOrder(stages.map((s) => (s.id === stageId ? { ...s, ...input } : s)));
    if (!sorted) throw errors.validation({ afterIds: 'These stages would wait for each other, so none of them could start' });

    const after = pushLater(sorted);
    const moved = await save(db, auth, stages, after);
    await db.query('DELETE FROM stage_links WHERE tenant_id = $1 AND stage_id = $2', [auth.tenantId, stageId]);
    await saveLinks(db, auth, stageId, input.afterIds);
    const now = after.find((s) => s.id === stageId);
    const others = moved.filter((s) => s.id !== stageId).length;
    const facts = (s) => ({ startsOn: s.startsOn, endsOn: s.endsOn, after: stages.filter((x) => s.afterIds.includes(x.id)).map((x) => x.name).join(', ') || null });
    await recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, action: 'update', entityType: 'stage', entityId: stageId,
      summary: `Planned stage ${old.name} of ${project.name}${others ? `, and ${others} later ${others === 1 ? 'stage' : 'stages'} moved` : ''}`, before: facts(old), after: facts(now) });
    // heldBack: it was put before a stage it waits for, so it starts later than asked
    return { movedOthers: others, heldBack: now.startsOn !== input.startsOn };
  });
  return { ...(await get(auth, found.project_id)), ...result };
}

export async function makeFirstPlan(auth, projectId) {
  await change(auth, projectId, async (db, project, stages) => {
    if (!stages.length) throw businessRule('NO_STAGES', 'Add the stages of this project first.');
    if (stages.some((s) => s.startsOn)) throw businessRule('HAS_PLAN', 'This project already has a plan. Refresh the page.');
    const plan = firstPlan(stages, project.start_date, project.target_end_date);
    await save(db, auth, stages, plan);
    await db.query('DELETE FROM stage_links WHERE tenant_id = $1 AND stage_id = ANY($2)', [auth.tenantId, stages.map((s) => s.id)]);
    for (const s of plan) await saveLinks(db, auth, s.id, s.afterIds);
    await recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, action: 'update', entityType: 'project', entityId: projectId, summary: `Made a first plan for ${project.name}` });
  });
  return get(auth, projectId);
}
