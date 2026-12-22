// Words shared by the invoice screens
import { formatDay } from '../projects/labels.js';

export const STATUS_LABELS = { draft: 'Draft', issued: 'Issued', paid: 'Paid', cancelled: 'Cancelled' };

// [chip colour, label]
export function invoiceState({ status, overdue }, isClient) {
  if (status === 'draft') return ['archived', 'Draft'];
  if (status === 'paid') return ['active', 'Paid'];
  if (status === 'cancelled') return ['archived', 'Cancelled'];
  if (overdue) return ['suspended', 'Overdue'];
  return ['pending', isClient ? 'To pay' : 'Issued'];
}

export function dueText(i) {
  if (i.status === 'paid') return `paid ${formatDay(i.paidOn)}`;
  if (i.status === 'cancelled') return `cancelled ${formatDay(i.cancelledOn)}`;
  return `${i.overdue ? 'was due' : 'pay by'} ${formatDay(i.dueOn)}`;
}
