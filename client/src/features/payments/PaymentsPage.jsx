// Expenses and payments (F4): what workers ask the business to pay
import { useState } from 'react';
import { usePages } from '../../hooks/usePages.js';
import InvoiceCards from './InvoiceCards.jsx';
import { STATUS_LABELS } from './labels.js';

export default function PaymentsPage() {
  const [status, setStatus] = useState('');
  const list = usePages(`/api/v1/worker-invoices?status=${status}`);
  return (
    <div className="screen narrow">
      <h1>Expenses and payments</h1>
      <div className="filters" role="group" aria-label="Show">
        {[['', 'All'], ...Object.entries(STATUS_LABELS)].filter(([key]) => key !== 'withdrawn').map(([key, label]) => (
          <button key={key} type="button" className={`filter${status === key ? ' is-active' : ''}`} aria-pressed={status === key} onClick={() => setStatus(key)}>{label}</button>
        ))}
      </div>
      <h2 className="form-section">Invoices from ABN workers</h2>
      <InvoiceCards list={list} showName empty={status ? 'No invoices here.' : 'No invoices yet. A worker sends one after you approve their hours.'} />
    </div>
  );
}
