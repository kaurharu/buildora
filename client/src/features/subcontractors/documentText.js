import { formatDay } from '../projects/labels.js';

const days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;

// [text, chip colour] of one document that is asked for
export function documentStatus({ state, daysLeft }) {
  if (state === 'missing') return ['Missing', 'suspended'];
  if (state === 'no_date') return ['No expiry date', 'suspended'];
  if (state === 'expired') return ['Expired', 'suspended'];
  if (state === 'expiring') return [daysLeft === 0 ? 'Ends today' : `Ends in ${days(daysLeft)}`, 'pending'];
  return ['Valid', 'active'];
}

export const documentLine = (d) =>
  [d.type !== d.label && d.type, d.number, d.expiresOn && `Expiry ${formatDay(d.expiresOn)}`].filter(Boolean).join(' · ');
