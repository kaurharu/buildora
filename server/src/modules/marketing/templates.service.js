// PDF templates of the platform (J3): the Platform Admin writes and publishes them, every business can use the published ones
import { query, withTransaction } from '../../db/pool.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { brochurePdf, portfolioPdf } from './marketingPdf.js';
import { sampleData } from './sample.js';

const COLUMNS = 'id, kind, name, colours, words, published';

export async function list() {
  const { rows } = await query(`SELECT ${COLUMNS} FROM pdf_templates ORDER BY kind, created_at, id`);
  return { items: rows };
}

export async function published(kind) {
  const { rows } = await query(`SELECT ${COLUMNS} FROM pdf_templates WHERE kind = $1 AND published ORDER BY created_at, id`, [kind]);
  return rows;
}

// The chosen template, or the oldest published one if it was taken back in the meantime
export async function pick(kind, id) {
  const all = await published(kind);
  return all.find((t) => t.id === id) ?? all[0];
}

const audit = (db, auth, entry) => recordAudit(db, { tenantId: null, actorUserId: auth.userId, entityType: 'pdf_template', ...entry });

export async function save(auth, id, { kind, name, colours, words }) {
  try {
    await withTransaction(async (db) => {
      const { rows: [before] } = id ? await db.query(`SELECT ${COLUMNS} FROM pdf_templates WHERE id = $1 FOR UPDATE`, [id]) : { rows: [] };
      if (id && !before) throw errors.notFound('Template');
      if (before && before.kind !== kind) throw errors.validation({ kind: 'The kind of a template cannot change' });
      const { rows: [after] } = before
        ? await db.query(`UPDATE pdf_templates SET name = $2, colours = $3, words = $4 WHERE id = $1 RETURNING ${COLUMNS}`, [id, name, colours, words])
        : await db.query(`INSERT INTO pdf_templates (kind, name, colours, words, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUMNS}`, [kind, name, colours, words, auth.userId]);
      await audit(db, auth, { action: before ? 'update' : 'create', entityId: after.id, summary: `${before ? 'Changed' : 'Added'} ${kind} template ${name}`, before, after });
    });
  } catch (err) {
    if (err.constraint === 'pdf_templates_name_uq') throw conflict('TEMPLATE_EXISTS', 'You already have a template with this name.', { name: 'Choose another name' });
    throw err;
  }
  return list();
}

export async function setPublished(auth, id, value) {
  await withTransaction(async (db) => {
    // Lock all of them: two people must not take back the last two at the same moment
    const { rows } = await db.query(`SELECT ${COLUMNS} FROM pdf_templates ORDER BY id FOR UPDATE`);
    const template = rows.find((t) => t.id === id);
    if (!template) throw errors.notFound('Template');
    if (template.published === value) return;
    if (!value && rows.filter((t) => t.kind === template.kind && t.published).length === 1) {
      throw businessRule('LAST_TEMPLATE', `This is the only published ${template.kind} template. Publish another one first.`);
    }
    await db.query('UPDATE pdf_templates SET published = $2 WHERE id = $1', [id, value]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `${value ? 'Published' : 'Took back'} ${template.kind} template ${template.name}`, before: { published: !value }, after: { published: value } });
  });
  return list();
}

export async function preview(template) {
  const { business, projects } = await sampleData();
  return template.kind === 'brochure'
    ? brochurePdf({ business, project: projects[0], template })
    : portfolioPdf({ business, projects, template });
}
