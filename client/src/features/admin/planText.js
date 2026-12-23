import { formatDay } from '../projects/labels.js';

export function paymentText({ payment, paidUntil }) {
  if (payment === 'not_paid') return 'not paid yet';
  return payment === 'paid' ? `paid until ${formatDay(paidUntil)}` : `payment overdue since ${formatDay(paidUntil)}`;
}
