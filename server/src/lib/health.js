// Project health (SRS BR-03 to BR-05, FR-PRG-04 to 06). A pure function: easy to unit test.
import { daysBetween } from './dates.js';

// BR-06: each business can choose its own gaps in Settings. These are the values it starts with.
export const HEALTH_RULES = { greenMaxGap: 5, yellowMaxGap: 15, tooEarlyShare: 0.1 };

const LABELS = { green: 'On track', yellow: 'Watch', red: 'Late' };
const result = (color, extra) => ({ color, label: LABELS[color], tooEarly: false, ...extra });

export function computeHealth({ status, progressPct, jobsTotal, startDate, targetEndDate, today, greenMaxGap = HEALTH_RULES.greenMaxGap, yellowMaxGap = HEALTH_RULES.yellowMaxGap }) {
  const plannedDays = Math.max(1, daysBetween(startDate, targetEndDate));
  const elapsed = daysBetween(startDate, today);
  const expectedPct = Math.min(100, Math.max(0, Math.round((elapsed / plannedDays) * 100)));
  const gap = expectedPct - progressPct;
  const base = { expectedPct, gap };

  // FR-PRG-06 and BR-05: a completed or 100% project is always green
  if (status === 'completed' || progressPct >= 100) return result('green', { ...base, gap: 0 });
  // BR-05: past the target end date and not finished
  if (today > targetEndDate) return result('red', base);
  // BR-04: too early to measure
  if (today < startDate || jobsTotal === 0 || elapsed < plannedDays * HEALTH_RULES.tooEarlyShare) {
    return result('yellow', { ...base, tooEarly: true });
  }
  if (gap <= greenMaxGap) return result('green', base);
  if (gap <= yellowMaxGap) return result('yellow', base);
  return result('red', base);
}

// Late first, then Watch, then On track (FR-DSH-01)
export const HEALTH_ORDER = { red: 0, yellow: 1, green: 2 };
