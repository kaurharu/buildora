// Reminders for services and papers of assets (G3). Only in work hours.
import { hourLocal, todayLocal } from '../lib/dates.js';
import { giveReminders } from '../modules/assets/checks.service.js';

// tenantId limits the run to one business (used by tests)
export async function runAssetJobs({ now = new Date(), tenantId = null } = {}) {
  const hour = hourLocal(now);
  if (hour < 8 || hour >= 17) return { assetReminders: 0 };
  return { assetReminders: await giveReminders({ today: todayLocal(now), tenantId }) };
}
