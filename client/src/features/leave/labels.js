import { formatDay } from '../projects/labels.js';
import { hoursText } from '../time/hours.js';

export const LEAVE_TYPES = {
  annual: 'Annual leave (holiday)',
  personal: 'Personal leave (sick, or caring for family)',
  unpaid: 'Unpaid leave',
  unavailable: 'Not available',
};
export const daysText = (r) => (r.firstDay === r.lastDay ? formatDay(r.firstDay) : `${formatDay(r.firstDay)} to ${formatDay(r.lastDay)}`);
export const balanceText = (minutes) => (minutes < 0 ? `${hoursText(-minutes)} below zero` : hoursText(minutes));

// Monday to Friday, 7.6 hours each: a full-time week is 38 hours
export function usualHours(firstDay, lastDay) {
  if (!firstDay || !lastDay || lastDay < firstDay) return '';
  let weekdays = 0;
  let count = 0;
  for (let d = new Date(`${firstDay}T00:00:00Z`); d <= new Date(`${lastDay}T00:00:00Z`) && count < 400; d.setUTCDate(d.getUTCDate() + 1)) {
    if (![0, 6].includes(d.getUTCDay())) weekdays += 1;
    count += 1;
  }
  return weekdays ? String(Number((weekdays * 7.6).toFixed(1))) : '';
}
