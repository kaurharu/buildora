import { formatDay } from '../projects/labels.js';

// [chip colour, label] of a worker's invoice
export function stateOf({ status, overdue }) {
  if (status === 'withdrawn') return ['archived', 'Withdrawn'];
  return overdue ? ['suspended', 'Overdue'] : ['pending', 'Submitted'];
}
export const dueText = (i) => (i.status === 'withdrawn' ? `withdrawn ${formatDay(i.withdrawnOn)}` : `${i.overdue ? 'was due' : 'pay by'} ${formatDay(i.dueOn)}`);
