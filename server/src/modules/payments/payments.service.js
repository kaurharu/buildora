// What a worker's invoice and an expense claim share: each step is saved, remembered and told to the worker (F4, F5, F12)
import { recordAudit } from '../../lib/audit.js';
import { dayText } from '../../lib/dates.js';
import { notify } from '../../lib/notify.js';
import { nextState } from './moves.js';

// Table and column names come only from this list, never from a request
const KINDS = {
  invoice: { table: 'worker_invoices', column: 'worker_invoice_id', entityType: 'worker_invoice', path: '/worker-invoices' },
  claim: { table: 'expense_claims', column: 'expense_claim_id', entityType: 'expense_claim', path: '/expense-claims' },
  progress: { table: 'progress_claims', column: 'progress_claim_id', entityType: 'progress_claim', path: '/progress-claims' },
  jobExpense: { table: 'job_expenses', column: 'job_expense_id', entityType: 'job_expense', path: '/job-expenses' },
};
const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });

export const addEvent = (db, auth, kind, id, { status, onDate = null, reference = null, reason = null }) => db.query(
  `INSERT INTO payment_events (tenant_id, ${KINDS[kind].column}, status, on_date, reference, reason, actor_id) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
  [auth.tenantId, id, status, onDate, reference, reason, auth.userId]);

export async function listEvents(db, tenantId, kind, id) {
  const { rows } = await db.query(
    `SELECT e.id, e.status, e.on_date AS "onDate", e.reference, e.reason, e.created_at AS at, u.full_name AS "by"
       FROM payment_events e JOIN users u ON u.id = e.actor_id WHERE e.tenant_id = $1 AND e.${KINDS[kind].column} = $2 ORDER BY e.id`,
    [tenantId, id]);
  return rows;
}

const TOLD = {
  approve: () => ['was approved', 'Next, the office pays it.'],
  reject: (s) => ['was rejected', `Reason: ${s.reason}`],
  delay: (s) => ['will be paid later', `Expected on ${dayText(s.expectedOn)}. Reason: ${s.reason}`],
  pay: (s) => ['was paid', `Paid on ${dayText(s.paidOn)}. Reference: ${s.reference}`],
  'undo-pay': () => ['is not paid yet', 'It was marked as paid by mistake.'],
};

// item: the locked row { id, status, submittedOn, userId, total } with its name for the worker and for the activity log.
// A progress claim is told to another business: then item.tell is { tenantId, userIds } instead of userId.
export async function applyMove(db, auth, kind, item, action, input) {
  const { table, entityType, path } = KINDS[kind];
  const next = nextState(action, item, input);
  await db.query(
    `UPDATE ${table} SET status = $3, status_reason = $4, rejected_on = $5, expected_on = $6, paid_on = $7, payment_reference = $8 WHERE tenant_id = $1 AND id = $2`,
    [auth.tenantId, item.id, next.status, next.reason, next.rejectedOn, next.expectedOn, next.paidOn, next.reference]);
  await addEvent(db, auth, kind, item.id, { ...next, onDate: next.paidOn ?? next.expectedOn });
  const [title, body] = TOLD[action](next);
  await notify(db, { ...(item.tell ?? { tenantId: auth.tenantId, userIds: [item.userId] }), kind: 'pay', link: `${path}/${item.id}`, title: `${item.name} ${title}`, body: `${AUD.format(item.total)}. ${body}` });
  await recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType, entityId: item.id, action: 'update', summary: `${item.fullName} ${title}`,
    before: { status: item.status }, after: Object.fromEntries(Object.entries(next).filter(([, v]) => v !== null)) });
  return next;
}
