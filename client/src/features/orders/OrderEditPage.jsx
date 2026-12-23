// New order, a reorder of an earlier one (/orders/new?from=…, E11), and editing a draft
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import OrderForm from './OrderForm.jsx';

// A draft may hold a supplier or material that was archived later; keep it in the lists
function withCurrent(order, { suppliers, materials }) {
  if (!order) return { suppliers, materials };
  const has = (list, id) => list.some((x) => x.id === id);
  return {
    suppliers: has(suppliers, order.supplierId) ? suppliers
      : [...suppliers, { id: order.supplierId, businessName: order.supplierName, email: order.supplierEmail }],
    materials: [...materials, ...order.items.filter((i) => !has(materials, i.materialId)).map((i) => ({ ...i, id: i.materialId, supplierId: null }))],
  };
}

// Same supplier, project, items and notes, at today's prices. The date is left empty on purpose, so it is always chosen.
function reorder(old, { suppliers, projects, materials, costCodes }) {
  const has = (list, id) => list.some((x) => x.id === id);
  return {
    supplierId: has(suppliers, old.supplierId) ? old.supplierId : '',
    projectId: has(projects, old.projectId) ? old.projectId : '',
    costCodeId: has(costCodes, old.costCodeId) ? old.costCodeId : '',
    timeOfDay: old.timeOfDay,
    notes: old.notes,
    items: old.items.filter((i) => has(materials, i.materialId)),
    missing: old.items.filter((i) => !has(materials, i.materialId)).map((i) => i.name),
  };
}

export default function OrderEditPage() {
  const { id } = useParams();
  const from = useSearchParams()[0].get('from');
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error } = useLoad(async () => {
    const [suppliers, projects, materials, codes, { gstRate }, benchmarks, saved] = await Promise.all([
      api('/api/v1/suppliers'), api('/api/v1/projects'), api('/api/v1/materials'), api('/api/v1/cost-codes'), api('/api/v1/orders/defaults'),
      api('/api/v1/materials/price-benchmarks').catch(() => ({ items: [] })), // only a hint: without it you can still order
      id || from ? api(`/api/v1/orders/${id || from}`) : null,
    ]);
    // An archived code stays only on the draft that already has it
    const costCodes = codes.items.filter((c) => c.status === 'active' || (id && c.id === saved.order.costCodeId));
    const lists = { suppliers: suppliers.items, projects: projects.items.filter((p) => p.status !== 'closed'), materials: materials.items, costCodes, gstRate, benchmarks: benchmarks.items };
    if (from && !id) return { ...lists, copy: reorder(saved.order, lists), copyOf: saved.order.number };
    return { ...lists, order: saved?.order };
  }, [id, from]);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { order, projects, copy, copyOf } = data;
  if (order && order.status !== 'draft') return <Navigate to={`/orders/${id}`} replace />;

  async function save(form) {
    const res = await api(id ? `/api/v1/orders/${id}` : '/api/v1/orders', { method: id ? 'PUT' : 'POST', body: form });
    toast(id ? 'Saved' : `${res.order.number} saved as a draft`);
    navigate(`/orders/${res.order.id}`, { replace: true });
  }

  return (
    <div className="screen narrow">
      <Link to={id ? `/orders/${id}` : '/orders'} className="back-link">‹ {id ? order.number : 'Orders'}</Link>
      <h1>{id ? `Edit ${order.number}` : 'New order'}</h1>
      {copy && <p className="muted">Copied from {copyOf} at today’s prices. Choose a delivery date.</p>}
      {copy?.missing.length > 0 && <p className="warn-text">No longer in your materials, so left out: {copy.missing.join(', ')}.</p>}
      <OrderForm key={id || from || 'new'} order={order || copy} projects={projects} costCodes={data.costCodes} gstRate={data.gstRate} benchmarks={data.benchmarks} {...withCurrent(order, data)} submitLabel={id ? 'Save changes' : 'Save draft order'} onSave={save} />
    </div>
  );
}
