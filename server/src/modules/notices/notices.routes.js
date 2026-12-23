// /api/v1/notices (3.17) and /api/v1/notifications (6.4)
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { query, withTransaction } from '../../db/pool.js';
import { errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { notify } from '../../lib/notify.js';

const signedIn = [authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor', 'employee', 'client')];
const admins = requireRole('owner', 'office_admin');

// ---------- Notice board ----------
export const noticeRoutes = Router();
noticeRoutes.use(...signedIn);

const noticeSchema = z.object({
  title: z.string({ message: 'Enter a title' }).trim().min(2, 'Enter a title').max(120),
  body: z.string({ message: 'Write the notice' }).trim().min(1, 'Write the notice').max(4000),
  audience: z.enum(['staff', 'everyone']).default('staff'),
  pinned: z.boolean().optional().default(false),
});

const noticeView = (r) => ({
  id: r.id, title: r.title, body: r.body, audience: r.audience, pinned: r.pinned,
  authorName: r.author_name, createdAt: r.created_at, updatedAt: r.updated_at,
});

// Clients see only notices for everyone; staff see all
async function listNotices(auth) {
  const { rows } = await query(
    `SELECT n.*, u.full_name AS author_name FROM notices n LEFT JOIN users u ON u.id = n.created_by
      WHERE n.tenant_id = $1 AND ($2 OR n.audience = 'everyone')
      ORDER BY n.pinned DESC, n.created_at DESC LIMIT 100`,
    [auth.tenantId, auth.role !== 'client'],
  );
  return { items: rows.map(noticeView), canPost: ['owner', 'office_admin'].includes(auth.role) };
}

noticeRoutes.get('/', async (req, res) => res.json(await listNotices(req.auth)));

noticeRoutes.post('/', admins, validateBody(noticeSchema), async (req, res) => {
  const { title, body, audience, pinned } = req.body;
  await withTransaction(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO notices (tenant_id, title, body, audience, pinned, created_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [req.auth.tenantId, title, body, audience, pinned, req.auth.userId],
    );
    const message = { tenantId: req.auth.tenantId, kind: 'notice', title: `Notice: ${title}`, body: body.slice(0, 200), link: '/notices' };
    const team = await db.query(`SELECT user_id FROM memberships WHERE tenant_id = $1 AND status = 'active'`, [req.auth.tenantId]);
    await notify(db, { ...message, userIds: team.rows.map((m) => m.user_id), exceptUserId: req.auth.userId });
    if (audience === 'everyone') {
      const clients = await db.query(`SELECT user_id FROM client_profiles WHERE tenant_id = $1 AND status = 'active'`, [req.auth.tenantId]);
      await notify(db, { ...message, userIds: clients.rows.map((c) => c.user_id), forClient: true });
    }
    await recordAudit(db, { tenantId: req.auth.tenantId, actorUserId: req.auth.userId, action: 'create', entityType: 'notice',
      entityId: rows[0].id, summary: `Posted notice ${title}`, after: { title, audience, pinned } });
  });
  res.status(201).json(await listNotices(req.auth));
});

noticeRoutes.put('/:id', uuidParam('id', 'Notice'), admins, validateBody(noticeSchema), async (req, res) => {
  const { title, body, audience, pinned } = req.body;
  const { rows } = await query(
    `UPDATE notices SET title = $3, body = $4, audience = $5, pinned = $6 WHERE tenant_id = $1 AND id = $2 RETURNING id`,
    [req.auth.tenantId, req.params.id, title, body, audience, pinned],
  );
  if (!rows[0]) throw errors.notFound('Notice');
  await recordAudit(null, { tenantId: req.auth.tenantId, actorUserId: req.auth.userId, action: 'update', entityType: 'notice',
    entityId: req.params.id, summary: `Changed notice ${title}` });
  res.json(await listNotices(req.auth));
});

noticeRoutes.delete('/:id', uuidParam('id', 'Notice'), admins, async (req, res) => {
  const { rows } = await query(`DELETE FROM notices WHERE tenant_id = $1 AND id = $2 RETURNING title`, [req.auth.tenantId, req.params.id]);
  if (!rows[0]) throw errors.notFound('Notice');
  await recordAudit(null, { tenantId: req.auth.tenantId, actorUserId: req.auth.userId, action: 'delete', entityType: 'notice',
    entityId: req.params.id, summary: `Deleted notice ${rows[0].title}` });
  res.json(await listNotices(req.auth));
});

// ---------- Notification centre ----------
export const notificationRoutes = Router();
notificationRoutes.use(...signedIn);

// Someone who is a client and on the team has two separate lists
const box = (auth) => [auth.userId, auth.tenantId, auth.role === 'client'];

async function listNotifications(auth) {
  const [{ rows }, unread] = await Promise.all([
    query(
      `SELECT id, kind, title, body, link, read_at, created_at FROM notifications
        WHERE user_id = $1 AND tenant_id = $2 AND for_client = $3 ORDER BY created_at DESC LIMIT 50`,
      box(auth),
    ),
    query(`SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND tenant_id = $2 AND for_client = $3 AND read_at IS NULL`, box(auth)),
  ]);
  return {
    items: rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, link: r.link, read: Boolean(r.read_at), createdAt: r.created_at })),
    unreadCount: unread.rows[0].n,
  };
}

notificationRoutes.get('/', async (req, res) => res.json(await listNotifications(req.auth)));
notificationRoutes.get('/unread-count', async (req, res) => {
  const { rows } = await query(`SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND tenant_id = $2 AND for_client = $3 AND read_at IS NULL`, box(req.auth));
  res.json({ unreadCount: rows[0].n });
});
notificationRoutes.post('/:id/read', uuidParam('id', 'Notification'), async (req, res) => {
  await query(`UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND user_id = $2 AND tenant_id = $3 AND for_client = $4`, [req.params.id, ...box(req.auth)]);
  res.json(await listNotifications(req.auth));
});
notificationRoutes.post('/read-all', async (req, res) => {
  await query(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND tenant_id = $2 AND for_client = $3 AND read_at IS NULL`, box(req.auth));
  res.json(await listNotifications(req.auth));
});
