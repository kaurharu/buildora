const LABELS = { active: 'Active', suspended: 'Suspended', pending: 'Pending activation', archived: 'Archived', deactivated: 'Deactivated' };

export default function StatusChip({ status }) {
  return <span className={`status-chip status-chip--${status}`}>{LABELS[status] || status}</span>;
}
