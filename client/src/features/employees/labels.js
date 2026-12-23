export const BASIS_LABELS = { full_time: 'Full time', part_time: 'Part time', casual: 'Casual' };
export const workerType = (e) => (e.role === 'supervisor' ? 'Site Supervisor' : `Employee (${e.employeeType.toUpperCase()})`);

// From the TFN declaration the person filled in when they started
export const TAX_LABELS = {
  threshold: 'Claims the tax-free threshold here',
  no_threshold: 'Claims it at another job',
  no_tfn: 'Gave no TFN (47% tax)',
};
