// Specification templates (1.7, B4): save one project's interior and exterior items, reuse them on another
import { query, withTransaction } from '../../db/pool.js';
import { errors, businessRule, conflict } from '../../lib/errors.js';
import { ADMINS, audit, forbidden, getSpecs, loadForEdit, loadProject } from './specs.service.js';

export async function list(auth) {
  if (!ADMINS.includes(auth.role)) throw forbidden();
  const { rows } = await query(
    `SELECT t.id, t.name, t.created_at AS "createdAt",
            json_agg(json_build_object('side', i.side, 'category', i.category, 'description', i.description) ORDER BY i.sort_order) AS items
       FROM spec_templates t JOIN spec_template_items i ON i.template_id = t.id
      WHERE t.tenant_id = $1
      GROUP BY t.id ORDER BY lower(t.name)`,
    [auth.tenantId],
  );
  return { items: rows };
}

// Dimensions are left out on purpose: they belong to one site
export async function save(auth, { name, projectId }) {
  if (!ADMINS.includes(auth.role)) throw forbidden();
  await loadProject(auth, projectId);
  try {
    await withTransaction(async (db) => {
      const { rows } = await db.query(`INSERT INTO spec_templates (tenant_id, name, created_by) VALUES ($1, $2, $3) RETURNING id`, [auth.tenantId, name, auth.userId]);
      const { rowCount } = await db.query(
        `INSERT INTO spec_template_items (tenant_id, template_id, side, category, description, sort_order)
         SELECT tenant_id, $3, side, category, description, row_number() OVER (ORDER BY side DESC, sort_order, id)
           FROM project_spec_items WHERE tenant_id = $1 AND project_id = $2`,
        [auth.tenantId, projectId, rows[0].id],
      );
      if (!rowCount) throw businessRule('NO_SPECS', 'Add interior or exterior items to this project first, then save them as a template.');
      await audit(auth, { action: 'create', entityType: 'spec_template', entityId: rows[0].id, summary: `Saved specification template ${name}`, after: { name, items: rowCount } }, db);
    });
  } catch (err) {
    if (err.code === '23505') throw conflict('TEMPLATE_NAME_TAKEN', 'You already have a template with this name.', { name: 'Choose another name' });
    throw err;
  }
  return list(auth);
}

export async function remove(auth, id) {
  if (!ADMINS.includes(auth.role)) throw forbidden();
  await withTransaction(async (db) => {
    const { rows } = await db.query(`DELETE FROM spec_templates WHERE tenant_id = $1 AND id = $2 RETURNING name`, [auth.tenantId, id]);
    if (!rows[0]) throw errors.notFound('Template');
    await audit(auth, { action: 'delete', entityType: 'spec_template', entityId: id, summary: `Deleted specification template ${rows[0].name}` }, db);
  });
  return list(auth);
}

// Adds the template's items after the project's own, inside the caller's transaction.
// Items the project already has are skipped, so applying a template twice adds nothing.
export async function copySpecs(db, { tenantId, userId }, projectId, templateId) {
  const { rows: [template] } = await db.query(`SELECT name FROM spec_templates WHERE tenant_id = $1 AND id = $2`, [tenantId, templateId]);
  if (!template) throw errors.notFound('Template');
  await db.query('SELECT 1 FROM projects WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tenantId, projectId]);
  const { rowCount } = await db.query(
    `INSERT INTO project_spec_items (tenant_id, project_id, side, category, description, sort_order, created_by)
     SELECT i.tenant_id, $2, i.side, i.category, i.description,
            i.sort_order + (SELECT COALESCE(max(p.sort_order), 0) FROM project_spec_items p WHERE p.project_id = $2 AND p.side = i.side), $4
       FROM spec_template_items i
      WHERE i.tenant_id = $1 AND i.template_id = $3
        AND NOT EXISTS (SELECT 1 FROM project_spec_items p
                         WHERE p.project_id = $2 AND p.side = i.side AND p.category = i.category AND lower(p.description) = lower(i.description))`,
    [tenantId, projectId, templateId, userId],
  );
  return { templateName: template.name, added: rowCount };
}

export async function apply(auth, projectId, templateId) {
  const p = await loadForEdit(auth, projectId);
  const added = await withTransaction(async (db) => {
    const copied = await copySpecs(db, auth, projectId, templateId);
    if (copied.added) {
      await audit(auth, { action: 'update', entityType: 'project', entityId: projectId,
        summary: `Applied specification template ${copied.templateName} to ${p.name}`, after: { itemsAdded: copied.added } }, db);
    }
    return copied.added;
  });
  return { ...(await getSpecs(auth, projectId)), added };
}
