// The office chooses where a claim lands in the project's budget (F12). Choosing saves at once.
import { api } from '../../api/client.js';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { money } from '../materials/money.js';

export default function CostCodeCard({ claim, url, onChange }) {
  const toast = useToast();
  const { data } = useLoad(() => api('/api/v1/cost-codes'));
  if (!data) return null;
  const codes = data.items.filter((c) => c.status === 'active' || c.id === claim.costCodeId);
  if (!codes.length) return null; // this business does not use cost codes

  async function choose(e) {
    try {
      onChange(await api(`${url}/cost-code`, { method: 'PUT', body: { costCodeId: e.target.value } }));
      toast('Cost code saved');
    } catch (err) {
      toast(err.message);
    }
  }

  return (
    <section className="card">
      <div className="field">
        <label htmlFor="cost-code">Cost code</label>
        <select id="cost-code" className="select select--block" value={claim.costCodeId ?? ''} onChange={choose}>
          <option value="" disabled>Choose…</option>
          {codes.map((c) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}
        </select>
      </div>
      <p className="muted small">Once approved, {money((Number(claim.amount) - Number(claim.gstAmount)).toFixed(2))} (without GST) counts here in the budget of {claim.projectName}.</p>
    </section>
  );
}
