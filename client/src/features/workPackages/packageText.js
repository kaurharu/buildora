import { formatDay } from '../projects/labels.js';
import { money } from '../materials/money.js';

export const PACKAGE_STATUS = {
  not_assigned: ['Not assigned', 'suspended'],
  in_house: ['In house', 'archived'],
  planned: ['Not sent yet', 'pending'],
  sent: ['Sent', 'pending'],
  accepted: ['Accepted', 'active'],
  working: ['Working', 'active'],
  complete: ['Complete', 'active'],
  declined: ['Declined', 'suspended'],
  cancelled: ['Cancelled', 'archived'],
};

export const datesText = ({ startsOn, endsOn }) => {
  if (startsOn && endsOn) return `${formatDay(startsOn)} to ${formatDay(endsOn)}`;
  if (startsOn) return `From ${formatDay(startsOn)}`;
  return endsOn ? `Until ${formatDay(endsOn)}` : '';
};

// The amount is never saved: it follows from the price and the percentage
export const retentionText = (price, pct) => {
  if (!pct) return 'None';
  return price ? `${pct}% (${money(Math.round(price * pct) / 100)})` : `${pct}%`;
};
