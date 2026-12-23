// The ratings of one job (H5). The main contractor can give its own here; the subcontractor reads them.
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import RatingForm from './RatingForm.jsx';
import { StarLines } from './Stars.jsx';

export default function JobRatings({ jobId, subName }) {
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`/api/v1/ratings/job/${jobId}`), [jobId]);
  const [open, setOpen] = useState(false);
  if (error) return <p className="field__error">{error.message}</p>;
  if (!data || (!data.canRate && data.items.length === 0)) return null;
  const own = data.items.find((r) => r.side === 'builder');
  async function saved() {
    setData(await api(`/api/v1/ratings/job/${jobId}`));
    setOpen(false);
    toast('Rating saved');
  }
  return (
    <section className="card">
      <h2 className="card__title">Ratings</h2>
      {data.items.filter((r) => !(open && r.side === 'builder')).map((r) => (
        <div key={r.id} className="rating">
          <strong>{r.side === 'client' ? 'Client' : r.mainName}</strong> <span className="muted small">{r.by}</span>
          <StarLines rating={r} />
          {r.comment && <p className="pre-line">{r.comment}</p>}
        </div>
      ))}
      {data.canRate && !open && <button type="button" className="btn btn--secondary btn--block" onClick={() => setOpen(true)}>{own ? 'Change your rating' : `Rate ${subName}`}</button>}
      {open && <RatingForm jobId={jobId} subName={subName} rating={own} onSaved={saved} onCancel={() => setOpen(false)} />}
    </section>
  );
}
