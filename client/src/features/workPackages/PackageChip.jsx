import { PACKAGE_STATUS } from './packageText.js';

// received: seen by the subcontractor, for whom a sent job is a new one
export default function PackageChip({ status, received = false }) {
  const [label, colour] = received && status === 'sent' ? ['New', 'pending'] : PACKAGE_STATUS[status];
  return <span className={`status-chip status-chip--${colour}`}>{label}</span>;
}
