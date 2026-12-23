// Site inductions (I4). The office writes one for each project; the workers and supervisors of the project sign it.
// It ends after some months. A change of the text can ask everyone to do it again.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, todayLocal } from '../../lib/dates.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { notify } from '../../lib/notify.js';
import { findProject } from '../projects/projects.repository.js';
import { longDay } from '../subcontractors/documents.service.js';

export const SOON = 14; // days before the end when it can be renewed and the person gets a notice
const isOffice = (auth) => ['owner', 'office_admin'].includes(auth.role);
const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'site_induction', ...entry });

// Worked out each time from the last day, never saved
function stateOf(expiresOn, today) {
  if (!expiresOn) return 'todo';
  if (expiresOn < today) return 'expired';
  return expiresOn <= addDays(today, SOON) ? 'expiring' : 'valid';
}

// Everyone who has to do the induction of an open project, with their newest signature that still counts for the text
const PEOPLE = `
  SELECT i.id AS "inductionId", i.version, i.tenant_id AS "tenantId", p.id AS "projectId", p.name AS "projectName", u.id, u.full_name AS name,
         r.id AS "recordId", r.signed_at AS "signedAt", r.expires_on AS "expiresOn"
    FROM site_inductions i
    JOIN projects p ON p.id = i.project_id AND p.status <> 'closed'
    JOIN project_assignments pa ON pa.project_id = p.id AND pa.tenant_id = p.tenant_id AND pa.status = 'active' AND pa.role_on_project IN ('worker', 'supervisor')
    JOIN memberships m ON m.user_id = pa.user_id AND m.tenant_id = pa.tenant_id AND m.status = 'active'
    JOIN users u ON u.id = pa.user_id
    LEFT JOIN LATERAL (SELECT id, signed_at, expires_on FROM induction_records r
                        WHERE r.induction_id = i.id AND r.user_id = u.id AND r.version >= i.min_version ORDER BY r.signed_at DESC LIMIT 1) r ON true`;

export async function list(auth) {
  const office = isOffice(auth);
  const [{ rows: projects }, { rows: people }] = await Promise.all([
    query(
      `SELECT p.id, p.name, i.id IS NOT NULL AS "hasInduction" FROM projects p LEFT JOIN site_inductions i ON i.project_id = p.id
        WHERE p.tenant_id = $1 AND p.status <> 'closed' AND ($2::uuid IS NULL OR EXISTS (
          SELECT 1 FROM project_assignments pa WHERE pa.project_id = p.id AND pa.user_id = $2 AND pa.status = 'active' AND pa.role_on_project IN ('worker', 'supervisor')))
        ORDER BY lower(p.name), p.id LIMIT 500`, [auth.tenantId, office ? null : auth.userId]),
    query(`${PEOPLE} WHERE i.tenant_id = $1`, [auth.tenantId]),
  ]);
  const today = todayLocal();
  const items = projects.map((p) => {
    const team = people.filter((x) => x.projectId === p.id);
    const me = team.find((x) => x.id === auth.userId);
    return {
      ...p,
      mine: !office && me ? { state: stateOf(me.expiresOn, today), expiresOn: me.expiresOn } : null,
      ...(auth.role !== 'employee' && { people: team.length, done: team.filter((x) => ['valid', 'expiring'].includes(stateOf(x.expiresOn, today))).length }),
    };
  });
  return { items: auth.role === 'employee' ? items.filter((i) => i.hasInduction) : items };
}

async function ownProject(auth, projectId) {
  const project = await findProject(auth, projectId);
  if (!project) throw errors.notFound('Project');
  return project;
}

const INDUCTION = `
  SELECT i.id, i.points, i.emergency, i.valid_months AS "validMonths", i.version, i.min_version AS "minVersion", i.updated_at AS "updatedAt", u.full_name AS "updatedBy"
    FROM site_inductions i JOIN users u ON u.id = i.updated_by WHERE i.tenant_id = $1 AND i.project_id = $2`;

export async function get(auth, projectId) {
  const project = await ownProject(auth, projectId);
  const open = project.status !== 'closed';
  const [{ rows: [induction] }, { rows: team }, { rows: records }] = await Promise.all([
    query(INDUCTION, [auth.tenantId, projectId]),
    query(`${PEOPLE} WHERE i.tenant_id = $1 AND p.id = $2 ORDER BY lower(u.full_name), u.id`, [auth.tenantId, projectId]),
    // Every signature ever given, also of people who left; a worker sees only their own
    query(
      `SELECT r.id, r.signed_name AS name, r.signed_at AS "signedAt", r.expires_on AS "expiresOn" FROM induction_records r JOIN site_inductions i ON i.id = r.induction_id
        WHERE i.tenant_id = $1 AND i.project_id = $2 AND ($3::uuid IS NULL OR r.user_id = $3) ORDER BY r.signed_at DESC, r.id LIMIT 200`,
      [auth.tenantId, projectId, auth.role === 'employee' ? auth.userId : null]),
  ]);
  const today = todayLocal();
  const withState = ({ id, name, recordId, signedAt, expiresOn }) => ({ id, name, recordId, signedAt, expiresOn, state: stateOf(expiresOn, today) });
  const me = team.find((x) => x.id === auth.userId);
  const mine = !isOffice(auth) && me ? withState(me) : null;
  return {
    projectId, projectName: project.name, canEdit: isOffice(auth) && open, induction: induction ?? null,
    mine, canSign: Boolean(mine) && mine.state !== 'valid', people: auth.role === 'employee' ? null : team.map(withState), records,
  };
}

// One signature with the exact text of that day
export async function getRecord(auth, id) {
  const { rows: [r] } = await query(
    `SELECT r.id, r.user_id AS "userId", i.project_id AS "projectId", p.name AS "projectName", r.points, r.emergency, r.signed_name AS name, r.signature, r.signed_at AS "signedAt", r.expires_on AS "expiresOn"
       FROM induction_records r JOIN site_inductions i ON i.id = r.induction_id JOIN projects p ON p.id = i.project_id WHERE r.tenant_id = $1 AND r.id = $2`, [auth.tenantId, id]);
  const allowed = r && (r.userId === auth.userId || isOffice(auth) || (auth.role === 'supervisor' && (await findProject(auth, r.projectId))));
  if (!allowed) throw errors.notFound('Induction');
  const { userId, ...record } = r;
  return record;
}

// Gives one notice, unless this person already got it. True when it was new.
async function tell(db, person, about, title, body) {
  const { rowCount } = await db.query('INSERT INTO induction_alerts (induction_id, user_id, about) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [person.inductionId, person.id, about]);
  if (rowCount) await notify(db, { tenantId: person.tenantId, userIds: [person.id], kind: 'safety', title, body, link: `/inductions/${person.projectId}` });
  return rowCount > 0;
}
const tellTodo = (db, person, minVersion) => tell(db, person, `todo:${minVersion}`, `Do the site induction of ${person.projectName}`, 'Read the rules and sign before you start work there.');

export async function save(auth, projectId, input) {
  await withTransaction(async (db) => {
    const project = await ownProject(auth, projectId);
    if (project.status === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed and read-only.');
    const changed = () => conflict('INDUCTION_CHANGED', 'Someone changed this induction in the meantime. Refresh the page.');
    const { rows: [before] } = await db.query(`${INDUCTION} FOR UPDATE OF i`, [auth.tenantId, projectId]);
    if ((before?.version ?? 0) !== input.version) throw changed();
    const values = [JSON.stringify(input.points), input.emergency, input.validMonths, auth.userId];
    const { rows: [i] } = before
      ? await db.query(
        `UPDATE site_inductions SET points = $2, emergency = $3, valid_months = $4, updated_by = $5, version = version + 1, min_version = CASE WHEN $6 THEN version + 1 ELSE min_version END
          WHERE id = $1 RETURNING id, min_version AS "minVersion"`, [before.id, ...values, input.everyoneAgain])
      : await db.query(
        `INSERT INTO site_inductions (tenant_id, project_id, points, emergency, valid_months, updated_by) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (project_id) DO NOTHING RETURNING id, min_version AS "minVersion"`, [auth.tenantId, projectId, ...values]);
    if (!i) throw changed(); // two people made the first one at the same moment
    const facts = (x) => ({ points: x.points, emergency: x.emergency, validMonths: x.validMonths });
    await audit(db, auth, {
      action: before ? 'update' : 'create', entityId: i.id, before: before && facts(before), after: facts(input),
      summary: before ? `Changed the site induction of ${project.name}${input.everyoneAgain ? ', everyone has to do it again' : ''}` : `Wrote the site induction of ${project.name}`,
    });
    const { rows: team } = await db.query(`${PEOPLE} WHERE i.id = $1`, [i.id]);
    for (const person of team.filter((x) => !x.expiresOn)) await tellTodo(db, person, i.minVersion);
  });
  return get(auth, projectId);
}

// version is the one on the screen: nobody signs a text they did not see
export async function sign(auth, projectId, { version, signature }) {
  await withTransaction(async (db) => {
    const project = await ownProject(auth, projectId);
    const { rows: [i] } = await db.query(`${INDUCTION} FOR UPDATE OF i`, [auth.tenantId, projectId]);
    if (!i) throw errors.notFound('Induction');
    if (i.version !== version) throw conflict('INDUCTION_CHANGED', 'The rules have changed. Refresh the page and read them again.');
    const { rows: [me] } = await db.query(`${PEOPLE} WHERE i.id = $1 AND u.id = $2`, [i.id, auth.userId]);
    if (!me) throw businessRule('NOT_IN_TEAM', 'Only the team of an open project can do this induction.');
    const today = todayLocal();
    if (stateOf(me.expiresOn, today) === 'valid') return; // a double tap changes nothing
    await db.query(
      `INSERT INTO induction_records (tenant_id, induction_id, user_id, version, points, emergency, signed_name, signature, expires_on)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ($9::date + make_interval(months => $10))::date)`,
      [auth.tenantId, i.id, auth.userId, i.version, JSON.stringify(i.points), i.emergency, me.name, signature, today, i.validMonths]);
    await audit(db, auth, { action: 'update', entityId: i.id, summary: `Did the site induction of ${project.name}` });
  });
  return get(auth, projectId);
}

// For the job: people who still have to do it (also when they joined the project later), and the ones whose induction ends
export async function giveNotices({ today, tenantId = null }) {
  const { rows } = await query(
    `SELECT n.*, i.min_version AS "minVersion" FROM (${PEOPLE}) n JOIN site_inductions i ON i.id = n."inductionId" JOIN tenants t ON t.id = i.tenant_id AND t.status = 'active'
      WHERE ($1::uuid IS NULL OR i.tenant_id = $1) AND (n."expiresOn" IS NULL OR n."expiresOn" <= $2::date)
        AND NOT EXISTS (SELECT 1 FROM induction_alerts a WHERE a.induction_id = i.id AND a.user_id = n.id AND a.about = CASE
              WHEN n."expiresOn" IS NULL THEN 'todo:' || i.min_version WHEN n."expiresOn" < $3::date THEN 'expired:' || n."expiresOn" ELSE 'soon:' || n."expiresOn" END)`,
    [tenantId, addDays(today, SOON), today]);
  let given = 0;
  for (const person of rows) {
    const state = stateOf(person.expiresOn, today);
    const isNew = await withTransaction((db) => {
      if (state === 'todo') return tellTodo(db, person, person.minVersion);
      if (state === 'expired') return tell(db, person, `expired:${person.expiresOn}`, `Your induction for ${person.projectName} has expired`, 'Do it again before you go on with your work there.');
      return tell(db, person, `soon:${person.expiresOn}`, `Your induction for ${person.projectName} ends soon`, `The last day is ${longDay(person.expiresOn)}. You can do it again now.`);
    });
    if (isNew) given += 1;
  }
  return given;
}
