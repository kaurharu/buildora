import { formatDay } from '../projects/labels.js';

const STATUS = { draft: ['archived', 'Not sent'], requested: ['pending', 'Waiting for a price'], quoted: ['pending', 'Price is here'], booked: ['active', 'Booked'], returned: ['archived', 'Returned'], cancelled: ['cancelled', 'Cancelled'] };
export const statusOf = (h) => (h.overdue ? ['expired', 'Late to return'] : STATUS[h.status]);
export const daysText = (n) => (n === 1 ? '1 day' : `${n} days`);
export const periodText = (h) => `${formatDay(h.firstDay)} to ${formatDay(h.returnedOn ?? h.lastDay)}`;
