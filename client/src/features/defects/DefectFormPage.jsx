// Report a defect with photos, or change one that is still open (H7)
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { uploadReceipt } from '../../api/upload.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import ReceiptPicker from '../expenses/ReceiptPicker.jsx';

const ACCEPTED = ['accepted', 'working', 'complete'];

export default function DefectFormPage() {
  const { projectId, id } = useParams();
  const { data, error } = useLoad(async () => {
    const defect = id ? (await api(`/api/v1/defects/${id}`)).defect : null;
    if (defect && !defect.isMain) return { defect, jobs: [] };
    const { items } = await api(`/api/v1/projects/${projectId ?? defect.projectId}/work-packages`);
    // Only a subcontractor who accepted a job can get a defect; the one who has it now stays in the list
    return { defect, jobs: items.filter((w) => w.subcontractor && (ACCEPTED.includes(w.status) || w.id === defect?.jobId)) };
  }, [id, projectId]);
  return (
    <div className="screen narrow">
      <Link to={id ? `/defects/${id}` : `/projects/${projectId}?tab=defects`} className="back-link">‹ {id ? 'Defect' : 'Project'}</Link>
      <h1>{id ? 'Change defect' : 'Report a defect'}</h1>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && (data.defect && !(data.defect.canCheck && data.defect.status === 'open')
        ? <div className="info-box">This defect can no longer be changed.</div>
        : <DefectForm projectId={projectId} defect={data.defect} jobs={data.jobs} />)}
    </div>
  );
}

function DefectForm({ projectId, defect, jobs }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({ title: defect?.title ?? '', place: defect?.place ?? '', details: defect?.details ?? '', dueOn: defect?.dueOn ?? '', workPackageId: defect?.jobId ?? '' });
  const [files, setFiles] = useState([]);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(null); // the text on the button while saving
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy('Saving…');
    let saved;
    try {
      ({ defect: saved } = await api(defect ? `/api/v1/defects/${defect.id}` : `/api/v1/projects/${projectId}/defects`, { method: defect ? 'PUT' : 'POST', body: form }));
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setMessage(err.message);
      setBusy(null);
      return;
    }
    // The defect is saved now. A photo that fails can be added on the next screen.
    try {
      for (const [i, file] of files.entries()) {
        setBusy(`Photo ${i + 1} of ${files.length}…`);
        await uploadReceipt(`/api/v1/defects/${saved.id}`, file, 'photos');
      }
      toast(defect ? 'Saved' : 'Defect reported');
    } catch (err) {
      toast(`Defect saved, but not every photo. ${err.message}`);
    }
    navigate(`/defects/${saved.id}`, { replace: true });
  }

  return (
    <form onSubmit={save} noValidate>
      <ErrorBox title={message} />
      <section className="card">
        <Field {...field('title')} label="What is wrong?" maxLength={120} autoComplete="off" hint="For example: Paint is peeling off the wall" />
        <Field {...field('place')} label="Where is it?" optional maxLength={120} autoComplete="off" hint="For example: Bedroom 2, next to the window" />
        <Field {...field('details')} label="More details" optional as="textarea" rows={3} maxLength={2000} />
        <div className="field">
          <label htmlFor="workPackageId">Who has to fix it?</label>
          <select id="workPackageId" className="select select--block" value={form.workPackageId} aria-invalid={errors.workPackageId ? true : undefined} onChange={field('workPackageId').onChange}>
            <option value="">Our own team</option>
            {jobs.map((w) => <option key={w.id} value={w.id}>{w.subcontractor.businessName} ({w.trade.name})</option>)}
          </select>
          {errors.workPackageId ? <p className="field__error">{errors.workPackageId}</p> : <p className="field__hint">You can choose subcontractors who accepted a job on this project.</p>}
        </div>
        <Field {...field('dueOn')} label="Fix by" optional type="date" />
      </section>
      {!defect && <ReceiptPicker files={files} onChange={setFiles} disabled={Boolean(busy)} title="Photos" noun="photo" />}
      <button type="submit" className="btn btn--primary btn--block" disabled={Boolean(busy)}>{busy || (defect ? 'Save changes' : 'Report defect')}</button>
    </form>
  );
}
