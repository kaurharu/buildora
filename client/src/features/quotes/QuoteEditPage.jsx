// New quote, and editing a draft
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import QuoteForm from './QuoteForm.jsx';

export default function QuoteEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error } = useLoad(async () => {
    const [clients, projects, codes, stages, specs, defaults, saved] = await Promise.all([
      api('/api/v1/clients'), api('/api/v1/projects'), api('/api/v1/cost-codes'), api('/api/v1/stage-templates'), api('/api/v1/spec-templates'), api('/api/v1/quotes/defaults'), id ? api(`/api/v1/quotes/${id}`) : null,
    ]);
    const quote = saved?.quote;
    // Someone or something archived later stays only on the draft that already has it
    return {
      quote,
      gstRate: defaults.gstRate,
      templates: { stages: stages.items, specs: specs.items },
      clients: clients.items.filter((c) => c.status === 'active' || c.id === quote?.clientId),
      projects: projects.items.filter((p) => p.status !== 'closed' || p.id === quote?.forProjectId),
      costCodes: codes.items.filter((c) => c.status === 'active' || quote?.lines.some((l) => l.costCodeId === c.id)),
    };
  }, [id]);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { quote } = data;
  if (quote && quote.status !== 'draft') return <Navigate to={`/quotes/${id}`} replace />;

  async function save(form) {
    const res = await api(id ? `/api/v1/quotes/${id}` : '/api/v1/quotes', { method: id ? 'PUT' : 'POST', body: form });
    toast(id ? 'Saved' : `${res.quote.number} saved as a draft`);
    navigate(`/quotes/${res.quote.id}`, { replace: true });
  }

  return (
    <div className="screen narrow">
      <Link to={id ? `/quotes/${id}` : '/quotes'} className="back-link">‹ {id ? quote.number : 'Quotes'}</Link>
      <h1>{id ? `Edit ${quote.number}` : 'New quote'}</h1>
      <QuoteForm key={id || 'new'} {...data} submitLabel={id ? 'Save changes' : 'Save draft quote'} onSave={save} />
    </div>
  );
}
