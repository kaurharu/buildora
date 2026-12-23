import { formatDay } from '../projects/labels.js';

export const KINDS = { service: 'Service', paper: 'Paper' };
export const stateChip = { late: 'expired', soon: 'pending', ok: 'active' };
export const stateLabel = (k) => ({ late: k.kind === 'paper' ? 'Ended' : 'Late', soon: 'Soon', ok: 'OK' })[k.state];
export const dueText = (k) => `${k.kind === 'paper' ? 'Valid until' : 'Due on'} ${formatDay(k.dueOn)}`;
