// The client rates the subcontractors who finished work on their home (H5)
import { useState } from 'react';
import LoadMore from '../../components/LoadMore.jsx';
import { useToast } from '../../components/Toast.jsx';
import { usePages } from '../../hooks/usePages.js';
import RatingForm from './RatingForm.jsx';
import { StarLines } from './Stars.jsx';

function JobCard({ job }) {
  const toast = useToast();
  const [rating, setRating] = useState(job.rating);
  const [open, setOpen] = useState(false);
  const saved = (r) => { setRating(r); setOpen(false); toast('Thank you for your rating'); };
  return (
    <li className="card">
      <h2 className="card__title">{job.subName}</h2>
      <p className="muted">{job.trade}, {job.projectName}</p>
      {open && <RatingForm jobId={job.id} subName={job.subName} rating={rating} onSaved={saved} onCancel={() => setOpen(false)} />}
      {!open && rating && <><StarLines rating={rating} />{rating.comment && <p className="pre-line">{rating.comment}</p>}</>}
      {!open && <button type="button" className={`btn btn--block ${rating ? 'btn--secondary' : 'btn--primary'}`} onClick={() => setOpen(true)}>{rating ? 'Change your rating' : `Rate ${job.subName}`}</button>}
    </li>
  );
}

export default function RateSubcontractorsPage() {
  const list = usePages('/api/v1/ratings/to-rate');
  return (
    <div className="screen narrow">
      <h1>Rate Subcontractors</h1>
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.items?.length === 0 && <div className="card empty"><strong>Nothing to rate yet</strong><p className="muted">When a subcontractor finishes a job on your project, you can rate it here.</p></div>}
      <ul className="list">{list.items?.map((j) => <JobCard key={j.id} job={j} />)}</ul>
      <LoadMore list={list} />
    </div>
  );
}
