// Expenses and payments (F4): what workers ask the business to pay
import { usePages } from '../../hooks/usePages.js';
import InvoiceCards from './InvoiceCards.jsx';

export default function PaymentsPage() {
  const list = usePages('/api/v1/worker-invoices');
  return (
    <div className="screen narrow">
      <h1>Expenses and payments</h1>
      <h2 className="form-section">Invoices from ABN workers</h2>
      <InvoiceCards list={list} showName empty="No invoices yet. A worker sends one after you approve their hours." />
    </div>
  );
}
