const LABELS = { active: 'Active', expired: 'Expired', suspended: 'Suspended', pending: 'Pending activation', archived: 'Archived', deactivated: 'Deactivated', requested: 'Waiting', approved: 'Approved', declined: 'Declined', cancelled: 'Cancelled' };

export default function StatusChip({ status }) {
  return <span className={`status-chip status-chip--${status}`}>{LABELS[status] || status}</span>;
}
