export const STAFF_ROLE_LABELS = {
  owner: 'Builder / Contractor Owner',
  office_admin: 'Office Admin',
  supervisor: 'Site Supervisor',
  employee: 'Employee',
};

export function staffRoleLabel(u) {
  if (u.role === 'employee') return `Employee (${(u.employeeType || 'tfn').toUpperCase()})`;
  return STAFF_ROLE_LABELS[u.role] || u.role;
}

// FR-USR-01: the owner creates Office Admins; both create supervisors and employees
export function creatableRoles(myRole) {
  return myRole === 'owner' ? ['office_admin', 'supervisor', 'employee'] : ['supervisor', 'employee'];
}
