// When will a project finish at the speed of the last 4 weeks? (C4). Pure functions: easy to unit test.
import { env } from '../config/env.js';
import { addDays, daysBetween } from './dates.js';

export const FORECAST_RULES = {
  windowDays: 28, // long enough for a rainy week, short enough to notice a change
  minDays: 14, minJobs: 3, // less than this says nothing about speed
  warnFrom: 7, // days late before anyone is warned
  warnAgain: 14, // days worse than in the last warning
};

// SQL: jobs of project p that were done in the window. today is an SQL date.
export const doneRecently = (today = `(now() AT TIME ZONE '${env.timeZone}')::date`) => `
  (SELECT count(*)::int FROM jobs j WHERE j.project_id = p.id AND j.is_done
      AND (j.done_at AT TIME ZONE '${env.timeZone}')::date > ${today} - ${FORECAST_RULES.windowDays})`;

// Null: finished, not started, or too early to say
export function forecast({ status, jobsTotal, jobsDone, doneLately, startDate, targetEndDate, today }) {
  const left = jobsTotal - jobsDone;
  const running = daysBetween(startDate, today) + 1;
  if (!['planned', 'in_progress'].includes(status) || left <= 0 || running < FORECAST_RULES.minDays) return null;
  // Nothing was finished in the whole window: there is no speed, so no day either
  if (doneLately === 0) return running >= FORECAST_RULES.windowDays ? { stalled: true, finish: null, lateDays: null, jobsPerWeek: 0 } : null;
  if (jobsDone < FORECAST_RULES.minJobs) return null;
  const perDay = doneLately / Math.min(running, FORECAST_RULES.windowDays);
  const finish = addDays(today, Math.min(Math.ceil(left / perDay), 3650));
  return { stalled: false, finish, lateDays: daysBetween(targetEndDate, finish), jobsPerWeek: Math.round(perDay * 70) / 10 };
}

// What to remember and whether to warn. A warning starts at 7 days late but only ends at 0 days late,
// so a project that swings between 6 and 8 days does not warn again and again.
export function nextWarning(f, told) {
  if (!f) return { ...told, warn: null };
  if (f.stalled) return { finish: told.finish, stalled: true, warn: told.stalled ? null : 'stalled' };
  if (f.lateDays <= 0) return { finish: null, stalled: false, warn: null };
  const isNew = told.finish === null ? f.lateDays >= FORECAST_RULES.warnFrom : daysBetween(told.finish, f.finish) >= FORECAST_RULES.warnAgain;
  return { finish: isNew ? f.finish : told.finish, stalled: false, warn: isNew ? 'late' : null };
}
