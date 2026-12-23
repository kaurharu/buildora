// The steps something to be paid can take, and which step may follow which (F4, F5, F12).
// Anything not in this table is refused, so nothing is ever paid before it is approved.
import { z } from 'zod';
import { todayLocal } from '../../lib/dates.js';
import { businessRule, errors } from '../../lib/errors.js';

export const MOVES = {
  approve: { from: ['submitted'], to: 'approved' },
  reject: { from: ['submitted', 'approved', 'delayed'], to: 'rejected' },
  delay: { from: ['approved', 'delayed'], to: 'delayed' }, // delayed again: a new day
  pay: { from: ['approved', 'delayed'], to: 'paid' },
  'undo-pay': { from: ['paid'], to: 'approved' },
};
export const NAMES = { submitted: 'waiting for approval', approved: 'approved', rejected: 'rejected', delayed: 'delayed', paid: 'paid', withdrawn: 'withdrawn' };

const reason = z.string({ message: 'Say why' }).trim().min(3, 'Say why. The worker can read it.').max(300, 'Use 300 characters or fewer');
export const MOVE_SCHEMAS = {
  approve: z.object({}),
  reject: z.object({ reason }),
  delay: z.object({ expectedOn: z.iso.date('Choose the new day'), reason }),
  pay: z.object({
    paidOn: z.iso.date('Choose the day you paid'),
    reference: z.string({ message: 'Enter the bank reference' }).trim().min(2, 'Enter the bank reference, for example the receipt number').max(60, 'Use 60 characters or fewer'),
  }),
  'undo-pay': z.object({}),
};

// before: { status, submittedOn }. Returns the new values of the row.
export function nextState(action, before, input) {
  const { from, to } = MOVES[action];
  if (!from.includes(before.status)) throw businessRule('STATUS_CHANGED', `This is ${NAMES[before.status]} now. Refresh the page.`);
  const today = todayLocal();
  const invalid = (field, message) => errors.validation({ [field]: message });
  if (action === 'delay' && input.expectedOn < today) throw invalid('expectedOn', 'Choose today or a later date');
  if (action === 'pay' && input.paidOn > today) throw invalid('paidOn', 'Choose today or an earlier date');
  if (action === 'pay' && input.paidOn < before.submittedOn) throw invalid('paidOn', 'This is before it was sent to you');
  return {
    status: to,
    reason: input.reason ?? null,
    rejectedOn: to === 'rejected' ? today : null,
    expectedOn: input.expectedOn ?? null,
    paidOn: input.paidOn ?? null,
    reference: input.reference ?? null,
  };
}
