// All safety records of a project in one place (I5): incidents, toolbox talks, inductions and SWMS, on the screen and as a PDF.
import { query } from '../../db/pool.js';
import { todayLocal } from '../../lib/dates.js';
import { errors } from '../../lib/errors.js';
import { SEVERITY } from '../incidents/incidents.service.js';
import { findProject } from '../projects/projects.repository.js';
import { whsPdf } from './whsPdf.js';

// The law asks for 5 years for a notifiable incident; 7 years after the project is closed is on the safe side.
// Nothing is deleted after that day either: a person decides.
export const KEEP_YEARS = 7;
const keepUntil = (closedAt, lastRecord) => {
  if (!closedAt) return null;
  const from = [todayLocal(closedAt), lastRecord].filter(Boolean).sort().at(-1);
  return `${Number(from.slice(0, 4)) + KEEP_YEARS}${from.slice(4)}`.replace(/-02-29$/, '-03-01');
};

export async function list(auth) {
  const { rows } = await query(
    `SELECT p.id, p.name, p.status, p.closed_at AS "closedAt",
            (SELECT count(*)::int FROM incidents i WHERE i.project_id = p.id) AS incidents,
            (SELECT count(*)::int FROM toolbox_talks t WHERE t.project_id = p.id) AS talks,
            (SELECT count(*)::int FROM site_inductions s JOIN induction_records r ON r.induction_id = s.id WHERE s.project_id = p.id) AS inductions,
            (SELECT count(*)::int FROM swms_project_history h WHERE h.project_id = p.id AND EXISTS (SELECT 1 FROM swms_revisions r WHERE r.swms_id = h.swms_id AND r.status <> 'draft')) AS swms
       FROM projects p WHERE p.tenant_id = $1 ORDER BY (p.status = 'closed'), lower(p.name), p.id LIMIT 500`, [auth.tenantId]);
  return { items: rows.map(({ closedAt, ...p }) => p), keepYears: KEEP_YEARS };
}

const PHOTOS = (type, id) => `(SELECT count(*)::int FROM files f WHERE f.entity_type = '${type}' AND f.entity_id = ${id} AND f.status = 'ready' AND f.deleted_at IS NULL) AS photos`;

async function collect(auth, projectId) {
  const project = await findProject(auth, projectId);
  if (!project) throw errors.notFound('Project');
  const at = [auth.tenantId, projectId];
  const [{ rows: [business] }, { rows: incidents }, { rows: talks }, { rows: inductions }, { rows: swms }] = await Promise.all([
    query('SELECT business_name AS name FROM tenants WHERE id = $1', [auth.tenantId]),
    query(
      `SELECT i.id, i.title, i.severity, i.happened_on AS "happenedOn", to_char(i.happened_at, 'HH24:MI') AS "happenedAt", i.place, i.description, i.injured, i.first_response AS "firstResponse",
              i.regulator_told_on AS "regulatorToldOn", i.regulator_reference AS "regulatorReference", i.status, u.full_name AS "reportedBy", ${PHOTOS('incident', 'i.id')},
              (SELECT coalesce(json_agg(json_build_object('name', w.name, 'contact', w.contact, 'statement', w.statement) ORDER BY w.created_at, w.id), '[]') FROM incident_witnesses w WHERE w.incident_id = i.id) AS witnesses,
              (SELECT coalesce(json_agg(json_build_object('task', a.task, 'person', x.full_name, 'dueOn', a.due_on, 'doneAt', a.done_at) ORDER BY a.due_on, a.id), '[]') FROM incident_actions a JOIN users x ON x.id = a.assigned_to WHERE a.incident_id = i.id) AS actions
         FROM incidents i JOIN users u ON u.id = i.reported_by WHERE i.tenant_id = $1 AND i.project_id = $2 ORDER BY i.happened_on, i.happened_at, i.id`, at),
    query(
      `SELECT t.id, t.topic, t.held_on AS "heldOn", t.notes, t.finished_at AS "finishedAt", u.full_name AS "ledBy", ${PHOTOS('toolbox_talk', 't.id')},
              (SELECT coalesce(json_agg(json_build_object('name', a.name, 'company', a.company, 'signature', a.signature, 'signedAt', a.signed_at) ORDER BY a.signed_at, a.id), '[]') FROM toolbox_attendees a WHERE a.talk_id = t.id) AS signatures
         FROM toolbox_talks t JOIN users u ON u.id = t.led_by WHERE t.tenant_id = $1 AND t.project_id = $2 ORDER BY t.held_on, t.created_at, t.id`, at),
    query(
      `SELECT r.id, r.signed_name AS name, r.signature, r.signed_at AS "signedAt", r.expires_on AS "expiresOn", r.points, r.emergency
         FROM induction_records r JOIN site_inductions s ON s.id = r.induction_id WHERE r.tenant_id = $1 AND s.project_id = $2 ORDER BY r.signed_at, r.id`, at),
    // Each revision that was in use after the SWMS came to this project. The signatures are of everyone who signed that revision.
    query(
      `SELECT r.id, r.title, r.number, tc.name AS trade, r.steps, r.gear, r.published_at AS "publishedAt", r.review_on AS "reviewOn",
              (SELECT coalesce(json_agg(json_build_object('name', g.signed_name, 'signedAt', g.signed_at) ORDER BY g.signed_at, g.user_id), '[]') FROM swms_signatures g WHERE g.revision_id = r.id) AS signatures
         FROM swms_project_history h JOIN swms s ON s.id = h.swms_id AND s.tenant_id = $1 JOIN trade_categories tc ON tc.id = s.trade_category_id
         JOIN swms_revisions r ON r.swms_id = s.id AND r.status <> 'draft'
        WHERE h.project_id = $2 AND NOT EXISTS (SELECT 1 FROM swms_revisions n WHERE n.swms_id = s.id AND n.number > r.number AND n.published_at <= h.first_used_at)
        ORDER BY lower(r.title), s.id, r.number`, at),
  ]);
  const days = [...incidents.map((i) => i.happenedOn), ...talks.map((t) => t.heldOn), ...inductions.map((r) => todayLocal(r.signedAt))];
  return {
    project: { id: project.id, name: project.name, address: [project.street, project.suburb, project.state, project.postcode].filter(Boolean).join(', '), status: project.status },
    businessName: business.name, keepUntil: keepUntil(project.closed_at, days.sort().at(-1)), keepYears: KEEP_YEARS,
    incidents: incidents.map((i) => ({ ...i, severityLabel: SEVERITY[i.severity] })), talks, inductions, swms,
  };
}

// For the screen: one line for each record. The rest is behind its link, or in the PDF.
export async function get(auth, projectId) {
  const r = await collect(auth, projectId);
  return {
    project: r.project, keepUntil: r.keepUntil, keepYears: r.keepYears,
    incidents: r.incidents.map(({ id, title, happenedOn, severity, status }) => ({ id, title, happenedOn, severity, status })),
    talks: r.talks.map(({ id, topic, heldOn, finishedAt, signatures }) => ({ id, topic, heldOn, finished: Boolean(finishedAt), signed: signatures.length })),
    inductions: r.inductions.map(({ id, name, signedAt, expiresOn }) => ({ id, name, signedAt, expiresOn })),
    swms: r.swms.map(({ id, title, number, trade, signatures }) => ({ id, title, number, trade, signed: signatures.length })),
  };
}

export async function pdf(auth, projectId) {
  const records = await collect(auth, projectId);
  const name = records.project.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
  return { fileName: `WHS-records-${name}.pdf`, file: await whsPdf(records) };
}
