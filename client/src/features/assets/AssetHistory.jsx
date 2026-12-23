// Every time one machine was out (G2)
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { formatDay } from '../projects/labels.js';
import { CONDITIONS } from './labels.js';

const text = (c) => {
  if (c.status === 'preparing') return 'Check-out not finished';
  return c.status === 'out' ? `On site${c.overdue ? ', overdue' : ''}, back by ${formatDay(c.dueBack)}` : `Came back: ${CONDITIONS[c.inCondition]}`;
};

export default function AssetHistory({ assetId }) {
  const { data, error } = useLoad(() => api(`/api/v1/assets/${assetId}/checkouts`), [assetId]);
  if (error) return <p className="field__error">{error.message}</p>;
  if (!data?.items.length) return null;
  return (
    <section className="card" aria-label="Check-outs">
      <h2 className="card__title">Check-outs</h2>
      {data.items.map((c) => (
        <div key={c.id} className="roster__shift">
          <Link to={`/equipment/${c.id}`}>{c.projectName}</Link>
          <span className="muted small">{text(c)}</span>
        </div>
      ))}
    </section>
  );
}
