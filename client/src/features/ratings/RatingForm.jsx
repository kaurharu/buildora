// Give a rating or change it: three times stars and a comment (H5). For the office and for the client.
import { useState } from 'react';
import { api } from '../../api/client.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { PARTS, StarPicker } from './Stars.jsx';

export default function RatingForm({ jobId, subName, rating, onSaved, onCancel }) {
  const [form, setForm] = useState({ quality: rating?.quality ?? 0, timeliness: rating?.timeliness ?? 0, communication: rating?.communication ?? 0, comment: rating?.comment ?? '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const change = (k, value) => setForm((f) => ({ ...f, [k]: value }));

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      await onSaved((await api(`/api/v1/ratings/job/${jobId}`, { method: 'PUT', body: form })).rating);
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} noValidate>
      <ErrorBox title={message} />
      {PARTS.map(([key, label]) => <StarPicker key={key} name={`${key}-${jobId}`} label={label} value={form[key]} error={errors[key]} onChange={(n) => change(key, n)} />)}
      <Field id={`comment-${jobId}`} label="Comment" optional as="textarea" rows={3} maxLength={1000} value={form.comment} error={errors.comment} onChange={(e) => change('comment', e.target.value)}
        hint={`${subName} can read this and see your name`} />
      <div className="row">
        <button type="button" className="btn btn--link" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Saving…' : 'Save rating'}</button>
      </div>
    </form>
  );
}
