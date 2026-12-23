// Tells both offices when a document of a subcontractor with an open job ends within 14 days, and when it has ended (H1).
// The job goes on: only the main contractor can decide to stop work that has already started.
import { query, withTransaction } from '../db/pool.js';
import { daysBetween, hourLocal, todayLocal } from '../lib/dates.js';
import { notify, officeIds } from '../lib/notify.js';
import { complianceFor, longDay } from '../modules/subcontractors/documents.service.js';

const SOON = 14;

async function alert(link, item, kind) {
  const { mainId, subId, mainName, subName } = link;
  return withTransaction(async (db) => {
    const { rowCount } = await db.query(
      'INSERT INTO compliance_alerts (main_tenant_id, sub_tenant_id, requirement, kind, expires_on) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING',
      [mainId, subId, item.key, kind, item.doc.expires_on],
    );
    if (!rowCount) return false;
    const when = kind === 'expired' ? 'has expired' : `ends on ${longDay(item.doc.expires_on)}`;
    await notify(db, { tenantId: mainId, userIds: await officeIds(db, mainId, 'subcontractors'), kind: 'compliance', title: `${subName}: ${item.label} ${when}`, body: 'They have an open job with you.', link: `/subcontractors/${subId}` });
    await notify(db, { tenantId: subId, userIds: await officeIds(db, subId, 'compliance'), kind: 'compliance', title: `Your ${item.label} ${when}`, body: `${mainName} needs it for your job. ${item.key === 'swms' ? 'Review it under WHS.' : 'Add the new one in My profile.'}`, link: `/document-requests/${mainId}` });
    return true;
  });
}

// tenantId limits the run to one main contractor (used by tests)
export async function runComplianceJobs({ now = new Date(), tenantId = null } = {}) {
  const today = todayLocal(now);
  const hour = hourLocal(now);
  if (hour < 8 || hour >= 17) return { complianceAlerts: 0 };
  const { rows } = await query(
    `SELECT DISTINCT w.tenant_id AS "mainId", w.sub_tenant_id AS "subId", m.business_name AS "mainName", s.business_name AS "subName"
       FROM work_packages w
       JOIN projects p ON p.tenant_id = w.tenant_id AND p.id = w.project_id AND p.status <> 'closed'
       JOIN tenant_subcontractors ts ON ts.main_tenant_id = w.tenant_id AND ts.sub_tenant_id = w.sub_tenant_id AND ts.docs_shared_at IS NOT NULL
       JOIN tenants m ON m.id = w.tenant_id AND m.status = 'active'
       JOIN tenants s ON s.id = w.sub_tenant_id
      WHERE w.status IN ('sent', 'accepted', 'working') AND ($1::uuid IS NULL OR w.tenant_id = $1)`,
    [tenantId],
  );
  let given = 0;
  for (const link of rows) {
    try {
      const { items } = (await complianceFor(link.mainId, [link.subId], { query }, today)).get(link.subId);
      for (const item of items.filter((i) => i.doc?.expires_on)) {
        const daysLeft = daysBetween(today, item.doc.expires_on);
        if (daysLeft <= SOON && (await alert(link, item, daysLeft < 0 ? 'expired' : 'soon'))) given += 1;
      }
    } catch (err) {
      console.error(`Compliance alerts for ${link.subId} failed: ${err.message}`);
    }
  }
  return { complianceAlerts: given };
}
