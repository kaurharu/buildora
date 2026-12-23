import { formatDay } from '../projects/labels.js';

export const PACKAGE_STATUS = {
  not_assigned: ['Not assigned', 'suspended'],
  in_house: ['In house', 'archived'],
  planned: ['Not sent yet', 'pending'],
};

export const datesText = ({ startsOn, endsOn }) => {
  if (startsOn && endsOn) return `${formatDay(startsOn)} to ${formatDay(endsOn)}`;
  if (startsOn) return `From ${formatDay(startsOn)}`;
  return endsOn ? `Until ${formatDay(endsOn)}` : '';
};
