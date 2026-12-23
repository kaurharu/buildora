// Add contractor (FR-PLT-02): business, trades and owner login in one form
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import ContractorForm from './ContractorForm.jsx';

export default function NewTenantPage() {
  const navigate = useNavigate();

  async function save(body) {
    const res = await api('/api/v1/admin/tenants', { method: 'POST', body });
    navigate('/invitation', {
      replace: true,
      state: {
        invitation: res.invitation,
        person: { fullName: body.ownerFullName, email: res.invitation.email },
        roleLabel: `Contractor owner · ${res.tenant.businessName}`,
        title: 'Contractor added',
        backTo: '/admin/tenants',
        backLabel: 'Back to tenants',
      },
    });
  }

  return (
    <div className="screen narrow">
      <Link to="/admin/tenants" className="back-link">‹ Tenants</Link>
      <h1>Add contractor</h1>
      <ContractorForm tradesPath="/api/v1/admin/trade-categories" ownerHeading="Owner login" mayTypePassword submitLabel="Create contractor" busyLabel="Creating…" onSave={save} />
    </div>
  );
}
