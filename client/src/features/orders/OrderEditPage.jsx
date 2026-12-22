// New order, and editing a draft: loads the lists the form offers
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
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

export default function OrderEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error } = useLoad(async () => {
    const [suppliers, projects, materials, saved] = await Promise.all([
      api('/api/v1/suppliers'), api('/api/v1/projects'), api('/api/v1/materials'), id ? api(`/api/v1/orders/${id}`) : null,
    ]);
    return { suppliers: suppliers.items, projects: projects.items.filter((p) => p.status !== 'closed'), materials: materials.items, order: saved?.order };
  }, [id]);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { order, projects } = data;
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
      <OrderForm key={id || 'new'} order={order} projects={projects} {...withCurrent(order, data)} submitLabel={id ? 'Save changes' : 'Save draft order'} onSave={save} />
    </div>
  );
}
