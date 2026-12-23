// Words and colours for the steps of a defect (H7)
import { formatDay } from '../projects/labels.js';

export function stateOf(d) {
  if (d.status === 'closed') return ['active', 'Closed'];
  if (d.status === 'fixed') return ['pending', d.isMain ? 'Check it' : 'Fixed'];
  return d.overdue ? ['expired', 'Overdue'] : ['pending', 'To fix'];
}
export const dueText = (d) => (d.dueOn ? `fix by ${formatDay(d.dueOn)}` : null);
export const EVENTS = { reported: 'Reported', assigned: 'Given to', fixed: 'Fixed', reopened: 'Not fixed yet', closed: 'Closed' };
