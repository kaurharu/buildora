// One trade on a project: its terms, change them, or take it off (CR-06)
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import { money } from '../materials/money.js';
import PackageChip from './PackageChip.jsx';
import PackageForm from './PackageForm.jsx';
import { datesText } from './packageText.js';

function EditPackage({ workPackage: w, onSaved, onCancel }) {
  const { data, error } = useLoad(() => api(`/api/v1/projects/${w.project.id}`), [w.project.id]);
  if (error) return <p className="field__error">{error.message}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <>
      <PackageForm stages={data.stages} workPackage={w} submitLabel="Save changes"
        onSave={async (body) => onSaved(await api(`/api/v1/work-packages/${w.id}`, { method: 'PUT', body }))} />
      <button type="button" className="btn btn--link btn--block" onClick={onCancel}>Cancel</button>
    </>
  );
}

export default function PackagePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`/api/v1/work-packages/${id}`), [id]);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const w = data.workPackage;
  const open = w.project.status !== 'closed';
  const backTo = `/projects/${w.project.id}?tab=subcontractors`;

  async function remove() {
    try {
      await api(`/api/v1/work-packages/${id}`, { method: 'DELETE' });
      toast(`${w.trade.name} removed`);
      navigate(backTo, { replace: true });
    } catch (err) {
      toast(err.message);
    }
  }

  const rows = [
    ['Subcontractor', w.subcontractor && <Link to={`/subcontractors/${w.subcontractor.id}`}>{w.subcontractor.businessName}</Link>],
    ['Stage', w.stage?.name],
    ['Dates', datesText(w)],
    ['Agreed price', w.agreedPrice && `${money(w.agreedPrice)} without GST`],
    ['Retention', w.subcontractor && `${w.retentionPct}%`],
    ['Cost code', w.costCode?.name],
  ].filter(([, value]) => value);

  return (
    <div className="screen narrow">
      <Link to={backTo} className="back-link">‹ {w.project.name}</Link>
      <div className="screen__head">
        <h1>{w.trade.name}</h1>
        <PackageChip status={w.status} />
      </div>
      {editing ? (
        <EditPackage workPackage={w} onCancel={() => setEditing(false)} onSaved={(res) => { setData(res); setEditing(false); toast('Saved'); }} />
      ) : (
        <>
          {rows.length > 0 && <div className="card"><dl className="details">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div>}
          <div className="card">
            <h2 className="card__title">Scope of work</h2>
            <p className={w.scope ? 'pre-line' : 'muted'}>{w.scope || 'Nothing written yet.'}</p>
          </div>
          {open && <button type="button" className="btn btn--secondary btn--block" onClick={() => setEditing(true)}>Edit</button>}
          {open && !removing && <button type="button" className="btn btn--link btn--block danger-link" onClick={() => setRemoving(true)}>Remove this trade</button>}
          {removing && (
            <div className="card confirm">
              <strong>Remove {w.trade.name} from {w.project.name}?</strong>
              <div className="row">
                <button type="button" className="btn btn--link" onClick={() => setRemoving(false)}>Cancel</button>
                <button type="button" className="btn btn--danger" onClick={remove}>Yes, remove</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
