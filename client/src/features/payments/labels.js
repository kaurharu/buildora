import { formatDay } from '../projects/labels.js';

export const STATUS_LABELS = { draft: 'Draft', submitted: 'Submitted', approved: 'Approved', delayed: 'Payment delayed', paid: 'Paid', rejected: 'Rejected', withdrawn: 'Withdrawn' };
const COLOURS = { draft: 'archived', submitted: 'pending', approved: 'active', delayed: 'suspended', paid: 'active', rejected: 'archived', withdrawn: 'archived' };

// [chip colour, label] of something to be paid
export function stateOf({ status, overdue }) {
  if (overdue && status !== 'delayed') return ['suspended', 'Overdue'];
  return [COLOURS[status], STATUS_LABELS[status]];
}

export function dueText(i) {
  if (i.status === 'paid') return `paid ${formatDay(i.paidOn)}`;
  if (i.status === 'withdrawn') return `withdrawn ${formatDay(i.withdrawnOn)}`;
  if (i.status === 'rejected') return `rejected ${formatDay(i.rejectedOn)}`;
  if (i.status === 'delayed') return `${i.overdue ? 'was expected' : 'now expected'} ${formatDay(i.expectedOn)}`;
  return `${i.status === 'approved' ? 'approved, ' : ''}${i.overdue ? 'was due' : 'pay by'} ${formatDay(i.dueOn)}`;
}
