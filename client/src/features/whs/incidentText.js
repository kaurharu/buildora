// Words and colours for incidents (I3)
export const SEVERITIES = [
  ['near_miss', 'Near miss', 'Nobody was hurt, but it was close'],
  ['minor', 'Minor', 'Small injury or damage, first aid was enough'],
  ['serious', 'Serious', 'Someone needed a doctor or hospital, or people were in real danger'],
  ['critical', 'Critical', 'Someone died or could have died'],
];
export const severityLabel = (key) => SEVERITIES.find(([k]) => k === key)[1];
export const severityChip = (key) => ({ near_miss: 'archived', minor: 'pending', serious: 'expired', critical: 'expired' }[key]);
export const mayNeedRegulator = (key) => ['serious', 'critical'].includes(key);
