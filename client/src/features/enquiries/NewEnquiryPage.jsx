// Ask a contractor from the directory if they can do a job (5.16)
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { profileLine } from '../subcontractors/profileText.js';

export default function NewEnquiryPage() {
  const { contractorId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error: loadError } = useLoad(() => api(`/api/v1/contractors/${contractorId}`), [contractorId]);
  const [form, setForm] = useState({ subject: '', place: '', neededFrom: '', message: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: k, value: form[k], error: error?.fields?.[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { enquiry } = await api('/api/v1/enquiries', { method: 'POST', body: { ...form, contractorId } });
      toast('Enquiry sent');
      navigate(`/enquiries/${enquiry.id}`, { replace: true });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  if (loadError) return <div className="screen"><p className="field__error">{loadError.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const c = data.contractor;
  return (
    <div className="screen narrow">
      <Link to="/subcontractors?tab=find" className="back-link">‹ Find contractors</Link>
      <h1>Ask {c.businessName}</h1>
      <p className="muted">{profileLine(c)}</p>
      <form className="card" onSubmit={submit} noValidate>
        <Field {...field('subject')} label="What do you need?" maxLength={100} placeholder="Painting inside, 3 bedrooms" />
        <Field {...field('place')} label="Where" optional maxLength={80} placeholder="Paddington QLD" hint="The suburb is enough" />
        <Field {...field('neededFrom')} label="From" optional type="date" />
        <Field {...field('message')} label="Message" as="textarea" rows={6} maxLength={2000} />
        <p className="muted small">They see your business name, but not your phone or email. Add them to the message if you want a call.</p>
        <ErrorBox title={error?.message} />
        <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Sending…' : 'Send enquiry'}</button>
      </form>
    </div>
  );
}
