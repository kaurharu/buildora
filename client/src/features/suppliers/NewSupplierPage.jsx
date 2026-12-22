// Add a supplier (E1)
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useToast } from '../../components/Toast.jsx';
import SupplierForm from './SupplierForm.jsx';

export default function NewSupplierPage() {
  const navigate = useNavigate();
  const toast = useToast();

  async function save(form) {
    const { supplier } = await api('/api/v1/suppliers', { method: 'POST', body: form });
    toast('Supplier added');
    navigate(`/suppliers/${supplier.id}`, { replace: true });
  }

  return (
    <div className="screen narrow">
      <Link to="/suppliers" className="back-link">‹ Suppliers</Link>
      <h1>Add supplier</h1>
      <SupplierForm submitLabel="Add supplier" onSave={save} />
    </div>
  );
}
