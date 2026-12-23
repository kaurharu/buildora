// Reminders for services and papers of assets (G3), and for hired machines on their last day (G4). Only in work hours.
import { hourLocal, todayLocal } from '../lib/dates.js';
import { remindBack } from '../modules/hires/hires.service.js';
import { giveReminders } from '../modules/assets/checks.service.js';

// tenantId limits the run to one business (used by tests)
export async function runAssetJobs({ now = new Date(), tenantId = null } = {}) {
  const hour = hourLocal(now);
  if (hour < 8 || hour >= 17) return { assetReminders: 0, hireReminders: 0 };
  const today = todayLocal(now);
  return { assetReminders: await giveReminders({ today, tenantId }), hireReminders: await remindBack({ today, tenantId }) };
}
