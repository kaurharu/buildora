// The defects of one subcontractor's job (H7). The same card for both businesses; hidden when there are none.
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { dueText, stateOf } from './defectText.js';

export default function JobDefects({ jobId }) {
  const { data, error } = useLoad(() => api(`/api/v1/defects/job/${jobId}`), [jobId]);
  if (error) return <p className="field__error">{error.message}</p>;
  if (!data?.items.length) return null;
  return (
    <section className="card">
      <h2 className="card__title">Defects</h2>
      <ul className="sample-list">
        {data.items.map((d) => {
          const [chip, label] = stateOf(d);
          return (
            <li key={d.id} className="sample-list__row">
              <div><Link to={`/defects/${d.id}`}>{d.title}</Link><span className="muted small">{[d.place, dueText(d)].filter(Boolean).join(' · ')}</span></div>
              <span className={`status-chip status-chip--${chip}`}>{label}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
