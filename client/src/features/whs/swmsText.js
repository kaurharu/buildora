// Words and colours for the SWMS library (I1)
import { dayBox, timeText } from '../time/hours.js';
import { formatDay } from '../projects/labels.js';

const STATES = { valid: ['active', 'Valid'], expiring: ['pending', 'Review soon'], expired: ['expired', 'Review needed'] };
export const chipOf = (state) => STATES[state] || ['pending', 'Draft'];
export const momentText = (at) => `${formatDay(dayBox(new Date(at)))}, ${timeText(at)}`;
