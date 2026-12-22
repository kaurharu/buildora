// Words and sums shared by the variation screens
import { estimate } from '../quotes/quoteText.js';

export const STATUS_CHIPS = { requested: 'pending', priced: 'active' };
export const STATUS_LABELS = { requested: 'Needs a price', priced: 'Priced' };
const CLIENT_LABELS = { ...STATUS_LABELS, requested: 'With your builder' };
export const statusLabel = (status, isClient) => (isClient ? CLIENT_LABELS : STATUS_LABELS)[status];

export const daysText = (n) => (n === 0 ? 'No extra days' : `${n} extra ${n === 1 ? 'day' : 'days'}`);

// The live price while typing: the same sum as one line of a quote
export const priceOf = (costAmount, markupPct, gstRate) => estimate([{ costAmount }], markupPct, gstRate);
