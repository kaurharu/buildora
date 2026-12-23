// Invite a business that is not on Buildora yet (CT-07). One that is already here joins my list instead (CT-08).
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useToast } from '../../components/Toast.jsx';
import ContractorForm from '../admin/ContractorForm.jsx';

export default function InvitePage() {
  const navigate = useNavigate();
  const toast = useToast();

  async function save(body) {
    const res = await api('/api/v1/subcontractors/invite', { method: 'POST', body });
    const { id, businessName } = res.subcontractor;
    if (res.alreadyOnBuildora) {
      toast(`${businessName} is already on Buildora, so it was added to your list`);
      navigate(`/subcontractors/${id}`, { replace: true });
      return;
    }
    navigate('/invitation', {
      replace: true,
      state: {
        invitation: res.invitation,
        person: { fullName: body.ownerFullName, email: res.invitation.email },
        roleLabel: `Contractor owner · ${businessName}`,
        title: 'Business invited',
        backTo: `/subcontractors/${id}`,
        backLabel: 'Open this subcontractor',
      },
    });
  }

  return (
    <div className="screen narrow">
      <Link to="/subcontractors" className="back-link">‹ Subcontractors</Link>
      <h1>Invite a business</h1>
      <p className="muted">They get their own Buildora account. They can sign in after Buildora has activated it.</p>
      <ContractorForm tradesPath="/api/v1/trade-categories" ownerHeading="Owner" submitLabel="Invite business" busyLabel="Inviting…" onSave={save} />
    </div>
  );
}
