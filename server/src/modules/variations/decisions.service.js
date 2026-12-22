// The answer to a variation (D2, D4). An approved one moves the project's end date here.
// The budget needs no update: it adds up the approved variations each time it is opened.
import { withTransaction } from '../../db/pool.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { notify, projectClientIds } from '../../lib/notify.js';
import { adminIds } from '../orders/orders.repository.js';
import * as repo from './variations.repository.js';
import { AUD, audit, checkOpen, get, OPEN, variationNumberText } from './variations.service.js';

// pricedAt says which price was on screen. If the builder changed it meanwhile, the answer is refused,
// so nobody ever agrees to an amount they have not seen.
export async function decide(auth, id, { status, pricedAt = null, reason = null }) {
  await withTransaction(async (db) => {
    const v = await repo.lockVariation(db, auth, id);
    if (!v) throw errors.notFound('Variation');
    if (v.status === status) return; // a double tap
    checkOpen(v.project_status);
    if (!OPEN.includes(v.status)) throw businessRule('VARIATION_DECIDED', `This variation is already ${v.status}.`);
    if (status !== 'rejected') {
      if (v.status !== 'priced') throw businessRule('NOT_PRICED', 'This variation has no price yet.');
      if (v.priced_at.getTime() !== new Date(pricedAt).getTime()) throw conflict('PRICE_CHANGED', 'The price was changed after you opened this. Please read it again.');
    }

    const number = variationNumberText(v.variation_number);
    const newEndDate = status === 'approved' ? await repo.moveEndDate(db, auth.tenantId, v.project_id, v.extra_days) : null;
    await repo.setDecision(db, auth, id, { status, reason, newEndDate });
    await audit(db, auth, { action: 'update', entityId: id, summary: `${status === 'approved' ? 'Approved' : status === 'rejected' ? 'Rejected' : 'Declined'} variation ${number} on ${v.project_name}`,
      before: { status: v.status }, after: { status, total: v.total, ...(reason && { reason }) } });
    if (newEndDate && newEndDate !== v.target_end_date) {
      await recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, action: 'update', entityType: 'project', entityId: v.project_id,
        summary: `Moved the end date of ${v.project_name} for variation ${number}`, before: { targetEndDate: v.target_end_date }, after: { targetEndDate: newEndDate } });
    }

    const byClient = auth.role === 'client';
    const userIds = byClient ? await adminIds(db, auth.tenantId) : await projectClientIds(db, auth.tenantId, v.project_id);
    await notify(db, { tenantId: auth.tenantId, userIds, kind: 'variation', link: `/variations/${id}`,
      title: `Variation ${number} ${status}`,
      body: `${v.title}${status === 'approved' ? ` · ${AUD.format(v.total)}` : ''}${reason ? ` · ${reason}` : ''}`.slice(0, 500) });
  });
  return get(auth, id);
}
