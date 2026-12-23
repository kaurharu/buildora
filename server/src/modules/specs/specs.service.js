// Specifications (1.4 to 1.6) and stage templates (1.7, FR-STG-04)
import { query, withTransaction } from '../../db/pool.js';
import { AppError, errors, businessRule, conflict } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { TRADE_TEMPLATES } from './tradeTemplates.js';
import * as projectsRepo from '../projects/projects.repository.js';
import { get as projectDetail } from '../projects/projects.service.js';

export const ADMINS = ['owner', 'office_admin'];
export const forbidden = (message = 'Not available for your role') => new AppError(403, 'FORBIDDEN', message);
export const audit = (auth, entry, db = null) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, ...entry });

const DIMENSIONS = {
  landAreaM2: 'land_area_m2', floorAreaM2: 'floor_area_m2', frontageM: 'frontage_m', depthM: 'depth_m',
  storeys: 'storeys', bedrooms: 'bedrooms', bathrooms: 'bathrooms', carSpaces: 'car_spaces',
};

// A project in the user's scope (404 outside it, DS-05)
export async function loadProject(auth, projectId) {
  const p = await projectsRepo.findProject(auth, projectId);
  if (!p) throw errors.notFound('Project');
  return p;
}

// Only the owner and Office Admin change specifications, and never on a closed project
export async function loadForEdit(auth, projectId) {
  if (!ADMINS.includes(auth.role)) throw forbidden('You can view the specification but not change it.');
  const p = await loadProject(auth, projectId);
  if (p.status === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed and read-only.');
  return p;
}

const itemView = (r) => ({ id: r.id, side: r.side, category: r.category, description: r.description, sortOrder: r.sort_order });

async function readDimensions(auth, projectId) {
  const cols = Object.entries(DIMENSIONS).map(([k, c]) => `${c}::float8 AS "${k}"`).join(', ');
  const { rows } = await query(`SELECT ${cols} FROM projects WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, projectId]);
  return rows[0];
}

export async function getSpecs(auth, projectId) {
  const p = await loadProject(auth, projectId);
  const { rows } = await query(
    `SELECT id, side, category, description, sort_order FROM project_spec_items
      WHERE tenant_id = $1 AND project_id = $2 ORDER BY side, sort_order`,
    [auth.tenantId, projectId],
  );
  return {
    dimensions: await readDimensions(auth, projectId),
    items: rows.map(itemView),
    canEdit: ADMINS.includes(auth.role) && p.status !== 'closed',
  };
}

export async function updateDimensions(auth, projectId, input) {
  const p = await loadForEdit(auth, projectId);
  const before = await readDimensions(auth, projectId);
  const keys = Object.keys(DIMENSIONS);
  await withTransaction(async (db) => {
    await db.query(
      `UPDATE projects SET ${keys.map((k, i) => `${DIMENSIONS[k]} = $${i + 3}`).join(', ')} WHERE tenant_id = $1 AND id = $2`,
      [auth.tenantId, projectId, ...keys.map((k) => input[k])],
    );
    await audit(auth, { action: 'update', entityType: 'project', entityId: projectId, summary: `Changed the area and dimensions of ${p.name}`,
      before, after: Object.fromEntries(keys.map((k) => [k, input[k]])) }, db);
  });
  return getSpecs(auth, projectId);
}

export async function addItem(auth, projectId, input) {
  const p = await loadForEdit(auth, projectId);
  await withTransaction(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO project_spec_items (tenant_id, project_id, side, category, description, sort_order, created_by)
       VALUES ($1, $2, $3, $4, $5, (SELECT COALESCE(max(sort_order), 0) + 1 FROM project_spec_items WHERE project_id = $2 AND side = $3), $6)
       RETURNING id`,
      [auth.tenantId, projectId, input.side, input.category, input.description, auth.userId],
    );
    await audit(auth, { action: 'create', entityType: 'spec_item', entityId: rows[0].id, summary: `Added ${input.side} spec ${input.category} to ${p.name}`,
      after: input }, db);
  });
  return getSpecs(auth, projectId);
}

async function loadItem(auth, id) {
  const { rows } = await query(`SELECT * FROM project_spec_items WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, id]);
  if (!rows[0]) throw errors.notFound('Specification item');
  return rows[0];
}

export async function updateItem(auth, id, input) {
  const item = await loadItem(auth, id);
  await loadForEdit(auth, item.project_id);
  const next = { side: input.side ?? item.side, category: input.category ?? item.category, description: input.description ?? item.description };
  await withTransaction(async (db) => {
    await db.query(`UPDATE project_spec_items SET side = $2, category = $3, description = $4 WHERE id = $1`, [id, next.side, next.category, next.description]);
    await audit(auth, { action: 'update', entityType: 'spec_item', entityId: id, summary: `Changed spec ${item.category}`,
      before: { side: item.side, category: item.category, description: item.description }, after: next }, db);
  });
  return getSpecs(auth, item.project_id);
}

export async function deleteItem(auth, id) {
  const item = await loadItem(auth, id);
  await loadForEdit(auth, item.project_id);
  await withTransaction(async (db) => {
    await db.query(`DELETE FROM project_spec_items WHERE id = $1`, [id]);
    await audit(auth, { action: 'delete', entityType: 'spec_item', entityId: id, summary: `Deleted spec ${item.category}`,
      before: { side: item.side, category: item.category, description: item.description } }, db);
  });
  return getSpecs(auth, item.project_id);
}

// ---------- Stage templates (1.7) ----------

export async function listTemplates(auth) {
  if (!ADMINS.includes(auth.role)) throw forbidden();
  const { rows } = await query(
    `SELECT t.id, t.name, t.created_at,
            COALESCE(json_agg(json_build_object('name', i.stage_name, 'jobs', i.job_titles) ORDER BY i.sort_order)
                     FILTER (WHERE i.id IS NOT NULL), '[]') AS stages
       FROM stage_templates t LEFT JOIN stage_template_items i ON i.template_id = t.id
      WHERE t.tenant_id = $1
      GROUP BY t.id ORDER BY lower(t.name)`,
    [auth.tenantId],
  );
  const { rows: trades } = await query(
    'SELECT c.name FROM tenant_trades tt JOIN trade_categories c ON c.id = tt.trade_category_id WHERE tt.tenant_id = $1', [auth.tenantId]);
  const mine = new Set(trades.map((t) => t.name.toLowerCase()));
  return {
    items: rows.map((r) => ({ id: r.id, name: r.name, stages: r.stages, createdAt: r.created_at })),
    // The same for every business, so they are not in the database
    builtIn: TRADE_TEMPLATES.map(({ key, name, trade, stages }) => ({ key, name, stages, isMyTrade: mine.has(trade?.toLowerCase()) })),
  };
}

// Saves a copy of a project's stages and job titles under a name
export async function saveTemplate(auth, { name, projectId }) {
  if (!ADMINS.includes(auth.role)) throw forbidden();
  await loadProject(auth, projectId);
  const stages = await projectsRepo.findStagesWithJobs(auth.tenantId, projectId);
  if (!stages.length) throw businessRule('NO_STAGES', 'Add stages to this project first, then save them as a template.');
  try {
    await withTransaction(async (db) => {
      const { rows } = await db.query(`INSERT INTO stage_templates (tenant_id, name, created_by) VALUES ($1, $2, $3) RETURNING id`, [auth.tenantId, name, auth.userId]);
      for (const [i, s] of stages.entries()) {
        await db.query(
          `INSERT INTO stage_template_items (tenant_id, template_id, stage_name, sort_order, job_titles) VALUES ($1, $2, $3, $4, $5)`,
          [auth.tenantId, rows[0].id, s.name, i + 1, JSON.stringify(s.jobs.map((j) => j.title))],
        );
      }
      await audit(auth, { action: 'create', entityType: 'stage_template', entityId: rows[0].id, summary: `Saved stage template ${name}`,
        after: { name, stages: stages.map((s) => s.name) } }, db);
    });
  } catch (err) {
    if (err.code === '23505') throw conflict('TEMPLATE_NAME_TAKEN', 'You already have a template with this name.', { name: 'Choose another name' });
    throw err;
  }
  return listTemplates(auth);
}

export async function deleteTemplate(auth, id) {
  if (!ADMINS.includes(auth.role)) throw forbidden();
  const { rows } = await query(`DELETE FROM stage_templates WHERE tenant_id = $1 AND id = $2 RETURNING name`, [auth.tenantId, id]);
  if (!rows[0]) throw errors.notFound('Template');
  await audit(auth, { action: 'delete', entityType: 'stage_template', entityId: id, summary: `Deleted stage template ${rows[0].name}` });
  return listTemplates(auth);
}

// Copies the template's stages and jobs to the end of the project's stage list, inside the caller's transaction
export async function copyStages(db, { tenantId, userId }, projectId, templateId) {
  const { rows: items } = await db.query(
    `SELECT i.stage_name, i.job_titles, t.name AS template_name
       FROM stage_templates t JOIN stage_template_items i ON i.template_id = t.id
      WHERE t.tenant_id = $1 AND t.id = $2 ORDER BY i.sort_order`,
    [tenantId, templateId],
  );
  if (!items.length) throw errors.notFound('Template');
  const { rows: [{ last }] } = await db.query(`SELECT COALESCE(max(sort_order), 0) AS last FROM stages WHERE project_id = $1`, [projectId]);
  const stageIds = [];
  for (const [i, item] of items.entries()) {
    const { rows: [stage] } = await db.query(
      `INSERT INTO stages (tenant_id, project_id, name, sort_order, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [tenantId, projectId, item.stage_name, last + i + 1, userId],
    );
    stageIds.push(stage.id);
    for (const [j, title] of item.job_titles.entries()) {
      await db.query(
        `INSERT INTO jobs (tenant_id, project_id, stage_id, title, sort_order, created_by) VALUES ($1, $2, $3, $4, $5, $6)`,
        [tenantId, projectId, stage.id, title, j + 1, userId],
      );
    }
  }
  await projectsRepo.recount(db, tenantId, projectId, stageIds);
  return { templateName: items[0].template_name, stages: items.map((i) => i.stage_name) };
}

export async function applyTemplate(auth, projectId, templateId) {
  const p = await loadForEdit(auth, projectId);
  await withTransaction(async (db) => {
    const { templateName, stages } = await copyStages(db, auth, projectId, templateId);
    await audit(auth, { action: 'update', entityType: 'project', entityId: projectId, summary: `Applied stage template ${templateName} to ${p.name}`, after: { stages } }, db);
  });
  return projectDetail(auth, projectId);
}
