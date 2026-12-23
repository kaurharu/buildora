import { PACKAGE_STATUS } from './packageText.js';

export default function PackageChip({ status }) {
  const [label, colour] = PACKAGE_STATUS[status];
  return <span className={`status-chip status-chip--${colour}`}>{label}</span>;
}
