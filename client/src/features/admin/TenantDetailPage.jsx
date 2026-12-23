// One contractor: details, suspend with a reason, reactivate, reset owner password (FR-PLT-04, FR-AUTH-14)
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import StatusChip from '../../components/StatusChip.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import { formatDate } from './TenantsPage.jsx';
import TenantPlan from './TenantPlan.jsx';

export default function TenantDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`/api/v1/admin/tenants/${id}`), [id]);
  const [suspending, setSuspending] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState(null);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const t = data.tenant;

  async function suspend(e) {
    e.preventDefault();
    try {
      const res = await api(`/api/v1/admin/tenants/${id}/suspend`, { method: 'POST', body: { reason } });
      setData(res);
      setSuspending(false);
      toast('Contractor suspended');
    } catch (err) {
      setReasonError(err.fields?.reason || err.message);
    }
  }

  async function reactivate() {
    const res = await api(`/api/v1/admin/tenants/${id}/reactivate`, { method: 'POST' });
    setData(res);
    toast(t.status === 'pending' ? 'Contractor activated' : 'Contractor reactivated');
  }

  async function setMayInvite(e) {
    try {
      setData(await api(`/api/v1/admin/tenants/${id}/invite-permission`, { method: 'PUT', body: { allowed: e.target.checked } }));
      toast('Saved');
    } catch (err) {
      toast(err.message);
    }
  }

  async function resetPassword() {
    const res = await api(`/api/v1/admin/tenants/${id}/reset-owner-password`, { method: 'POST' });
    navigate('/invitation', {
      state: {
        invitation: res.invitation,
        person: t.owner,
        roleLabel: `Contractor owner · ${t.businessName}`,
        title: 'New starting password',
        backTo: `/admin/tenants/${id}`,
        backLabel: 'Back to contractor',
      },
    });
  }

  return (
    <div className="screen narrow">
      <Link to="/admin/tenants" className="back-link">‹ Tenants</Link>
      <div className="screen__head">
        <h1>{t.businessName}</h1>
        <StatusChip status={t.status} />
      </div>
      {t.status === 'suspended' && <p className="warn-text">Suspended: {t.suspendedReason}</p>}

      {t.status === 'pending' && <div className="info-box"><p>{t.invitedBy ? `Invited by ${t.invitedBy.businessName}. ` : ''}The owner can sign in after you activate this contractor.</p></div>}

      <dl className="card details">
        <dt>Owner</dt><dd>{t.owner?.fullName}</dd>
        <dt>Email</dt><dd>{t.owner?.email}</dd>
        <dt>Mobile</dt><dd>{t.owner?.phone || '–'}</dd>
        <dt>ABN</dt><dd>{t.abn || '–'}</dd>
        <dt>Trades</dt><dd>{t.trades.map((tr) => tr.name).join(', ')}</dd>
        <dt>Active users</dt><dd>{t.userCount}</dd>
        {t.invitedBy && <><dt>Invited by</dt><dd>{t.invitedBy.businessName}</dd></>}
        <dt>Added</dt><dd>{formatDate(t.createdAt)}</dd>
      </dl>
      <TenantPlan key={t.id} tenant={t} onChange={setData} />
      <label className="check">
        <input type="checkbox" checked={t.mayInviteSubs} onChange={setMayInvite} />
        May invite subcontractors
      </label>
      <p className="muted small">Projects, clients and staff stay private to the contractor. The Platform Admin cannot see them.</p>

      <button type="button" className="btn btn--secondary btn--block" onClick={resetPassword}>
        Reset owner password and share again
      </button>

      {t.status === 'active' && !suspending && (
        <button type="button" className="btn btn--danger btn--block" onClick={() => setSuspending(true)}>
          Suspend contractor
        </button>
      )}
      {suspending && (
        <form className="card" onSubmit={suspend} noValidate>
          <Field id="reason" label="Reason for suspension" value={reason} onChange={(e) => setReason(e.target.value)} error={reasonError} hint="For example: plan not paid" />
          <p className="muted small">Everyone in this business is signed out and cannot sign in until you reactivate it. No data is deleted.</p>
          <div className="row">
            <button type="button" className="btn btn--secondary" onClick={() => setSuspending(false)}>Cancel</button>
            <button type="submit" className="btn btn--danger">Suspend</button>
          </div>
        </form>
      )}
      {t.status !== 'active' && (
        <button type="button" className="btn btn--primary btn--block" onClick={reactivate}>
          {t.status === 'pending' ? 'Activate contractor' : 'Reactivate contractor'}
        </button>
      )}
    </div>
  );
}
