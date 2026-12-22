// The GST rate comes from the tax settings (K2), so a new rate never needs a code change
import { env } from '../config/env.js';
import { query } from '../db/pool.js';

// SQL for the rate in percent at a moment, for example gstRateAt('o.sent_at')
export const gstRateAt = (moment) => `tax_setting('gst_rate', (${moment} AT TIME ZONE '${env.timeZone}')::date)`;

export async function gstRateToday() {
  const { rows } = await query(`SELECT ${gstRateAt('now()')}::float8 AS rate`);
  return rows[0].rate;
}

// What this business charges today. A business that is not registered for GST must not charge it.
export async function gstRateFor(tenantId) {
  const { rows } = await query(`SELECT CASE WHEN gst_registered THEN ${gstRateAt('now()')} ELSE 0 END::float8 AS rate FROM tenants WHERE id = $1`, [tenantId]);
  return rows[0].rate;
}
