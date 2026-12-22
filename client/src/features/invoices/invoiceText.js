// Words shared by the invoice screens
import { formatDay } from '../projects/labels.js';

export const STATUS_LABELS = { draft: 'Draft', issued: 'Issued' };

// [chip colour, label]
export function invoiceState({ status, overdue }, isClient) {
  if (status === 'draft') return ['archived', 'Draft'];
  if (overdue) return ['suspended', 'Overdue'];
  return ['pending', isClient ? 'To pay' : 'Issued'];
}

export const dueText = (i) => `${i.overdue ? 'was due' : 'pay by'} ${formatDay(i.dueOn)}`;
