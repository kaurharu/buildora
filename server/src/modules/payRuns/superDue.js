import { addBusinessDays } from '../../lib/dates.js';

// Payday Super: from 1 July 2026 super has to be in the fund within 7 business days after the payday.
// Public holidays are not known here, so this can only be too early, never too late.
export const superDueOn = (payOn) => addBusinessDays(payOn, 7);
