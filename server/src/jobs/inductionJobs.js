// Site inductions (I4): asks people to do theirs, 14 days before it ends, and when it has ended. Only in work hours.
import { hourLocal, todayLocal } from '../lib/dates.js';
import { giveNotices } from '../modules/inductions/inductions.service.js';

// tenantId limits the run to one business (used by tests)
export async function runInductionJobs({ now = new Date(), tenantId = null } = {}) {
  const hour = hourLocal(now);
  if (hour < 8 || hour >= 17) return { inductionNotices: 0 };
  return { inductionNotices: await giveNotices({ today: todayLocal(now), tenantId }) };
}
