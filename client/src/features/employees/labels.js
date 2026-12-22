export const BASIS_LABELS = { full_time: 'Full time', part_time: 'Part time', casual: 'Casual' };
export const workerType = (e) => (e.role === 'supervisor' ? 'Site Supervisor' : `Employee (${e.employeeType.toUpperCase()})`);
