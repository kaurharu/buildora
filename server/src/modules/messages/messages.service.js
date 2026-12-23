// Messages with staff (3.15): one conversation per person, shared by everyone in the office
import { query, withTransaction } from '../../db/pool.js';
import { AppError, businessRule, errors } from '../../lib/errors.js';
import { notify, officeIds } from '../../lib/notify.js';

const PAGE = 50;
const isOffice = (auth) => ['owner', 'office_admin'].includes(auth.role);

const MESSAGE = `m.id, m.author_id AS "authorId", u.full_name AS "authorName", m.kind, m.body, m.created_at AS "at"`;

// Everyone who can be written to, plus people who left but have a conversation. Newest first.
export async function list(auth) {
  const { rows } = await query(
    `SELECT s.user_id AS id, u.full_name AS "fullName", s.role, COALESCE(s.employee_type, 'tfn') AS "employeeType", s.status,
            l.body AS "lastBody", l.kind AS "lastKind", l.created_at AS "lastAt", l.author_id = s.user_id AS "lastFromThem",
            (SELECT count(*)::int FROM staff_messages m
              WHERE m.tenant_id = s.tenant_id AND m.staff_id = s.user_id AND m.author_id = s.user_id AND m.id > COALESCE(r.last_read_id, 0)) AS unread
       FROM memberships s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN message_reads r ON r.tenant_id = s.tenant_id AND r.staff_id = s.user_id AND r.reader_id = $2
       LEFT JOIN LATERAL (
         SELECT * FROM staff_messages m WHERE m.tenant_id = s.tenant_id AND m.staff_id = s.user_id ORDER BY m.id DESC LIMIT 1
       ) l ON true
      WHERE s.tenant_id = $1 AND s.role IN ('supervisor', 'employee') AND (s.status = 'active' OR l.id IS NOT NULL)
      ORDER BY l.id DESC NULLS LAST, u.full_name, s.user_id`,
    [auth.tenantId, auth.userId]);
  return { items: rows };
}

// A worker finds only their own conversation; any other one does not exist for them
async function findPerson(db, auth, staffId, lock = '') {
  if (!isOffice(auth) && staffId !== auth.userId) throw errors.notFound('Conversation');
  const { rows: [person] } = await db.query(
    `SELECT u.id, u.full_name AS "fullName", s.status FROM memberships s JOIN users u ON u.id = s.user_id
      WHERE s.tenant_id = $1 AND s.user_id = $2 AND s.role IN ('supervisor', 'employee') ${lock}`, [auth.tenantId, staffId]);
  if (!person) throw errors.notFound('Conversation');
  return person;
}

// before: older messages than this one. after: only what is new since then.
export async function get(auth, staffId, { before, after }) {
  const person = await findPerson({ query }, auth, staffId);
  const { rows } = await query(
    `SELECT ${MESSAGE} FROM staff_messages m JOIN users u ON u.id = m.author_id
      WHERE m.tenant_id = $1 AND m.staff_id = $2 AND ($3 OR m.kind = 'message') AND ($4::bigint IS NULL OR m.id < $4) AND ($5::bigint IS NULL OR m.id > $5)
      ORDER BY ${after ? 'm.id' : 'm.id DESC'} LIMIT ${PAGE + 1}`,
    [auth.tenantId, staffId, isOffice(auth), before, after]);
  const page = rows.slice(0, PAGE);
  return { person, messages: after ? page : page.reverse(), hasMore: rows.length > PAGE };
}

export async function send(auth, staffId, { body, kind }) {
  const office = isOffice(auth);
  if (kind === 'note' && !office) throw new AppError(403, 'FORBIDDEN', 'Only the office can save a note.');
  return withTransaction(async (db) => {
    // One message at a time in a conversation, so nobody who asks "what is new?" can miss one
    const person = await findPerson(db, auth, staffId, 'FOR UPDATE OF s');
    if (kind === 'message' && person.status !== 'active') throw businessRule('PERSON_INACTIVE', `${person.fullName} can no longer sign in, so they would not see this.`);
    const { rows: [message] } = await db.query(
      `WITH m AS (INSERT INTO staff_messages (tenant_id, staff_id, author_id, kind, body) VALUES ($1, $2, $3, $4, $5) RETURNING *)
       SELECT ${MESSAGE} FROM m JOIN users u ON u.id = m.author_id`, [auth.tenantId, staffId, auth.userId, kind, body]);
    if (kind === 'message') {
      const userIds = office ? [staffId] : await officeIds(db, auth.tenantId, 'messages');
      const link = office ? '/messages' : `/messages/${staffId}`;
      // Ten quick messages are one notification, not ten
      await db.query(`DELETE FROM notifications WHERE tenant_id = $1 AND user_id = ANY($2) AND kind = 'message' AND link = $3 AND read_at IS NULL`, [auth.tenantId, userIds, link]);
      await notify(db, { tenantId: auth.tenantId, userIds, kind: 'message', title: `Message from ${message.authorName}`, body: body.length > 120 ? `${body.slice(0, 117)}…` : body, link });
    }
    return message;
  });
}

export async function markRead(auth, staffId, { lastId }) {
  await findPerson({ query }, auth, staffId);
  await query(
    `INSERT INTO message_reads (tenant_id, staff_id, reader_id, last_read_id)
     SELECT $1, $2, $3, max(id) FROM staff_messages WHERE tenant_id = $1 AND staff_id = $2 AND id <= $4 HAVING max(id) IS NOT NULL
     ON CONFLICT (tenant_id, staff_id, reader_id) DO UPDATE SET last_read_id = greatest(message_reads.last_read_id, excluded.last_read_id)`,
    [auth.tenantId, staffId, auth.userId, lastId]);
  await query(`UPDATE notifications SET read_at = now() WHERE tenant_id = $1 AND user_id = $2 AND kind = 'message' AND link = $3 AND read_at IS NULL`,
    [auth.tenantId, auth.userId, isOffice(auth) ? `/messages/${staffId}` : '/messages']);
}
