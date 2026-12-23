// Expenses and payments (F4, H4): what workers and subcontractors ask the business to pay
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePages } from '../../hooks/usePages.js';
import ClaimCards from '../expenses/ClaimCards.jsx';
import ProgressClaimCards from '../progressClaims/ProgressClaimCards.jsx';
import JobExpenseCards from '../jobExpenses/JobExpenseCards.jsx';
import InvoiceCards from './InvoiceCards.jsx';
import { STATUS_LABELS } from './labels.js';

export default function PaymentsPage() {
  const [status, setStatus] = useState('');
  const list = usePages(`/api/v1/worker-invoices?status=${status}`);
  const claims = usePages(`/api/v1/expense-claims?status=${status}`);
  const progress = usePages(`/api/v1/progress-claims?status=${status}`);
  const jobExpenses = usePages(`/api/v1/job-expenses?status=${status}`);
  return (
    <div className="screen narrow">
      <h1>Expenses and payments</h1>
      <div className="filters" role="group" aria-label="Show">
        {[['', 'All'], ...Object.entries(STATUS_LABELS)].filter(([key]) => !['draft', 'withdrawn', 'ready', 'included'].includes(key)).map(([key, label]) => (
          <button key={key} type="button" className={`filter${status === key ? ' is-active' : ''}`} aria-pressed={status === key} onClick={() => setStatus(key)}>{label}</button>
        ))}
      </div>
      <h2 className="form-section">Progress claims from subcontractors</h2>
      <ProgressClaimCards list={progress} empty={status ? 'No claims here.' : 'No claims yet. A subcontractor sends one from a job you gave them.'} />
      <h2 className="form-section">Expenses of subcontractors</h2>
      <JobExpenseCards list={jobExpenses} empty={status ? 'No expenses here.' : 'No expenses yet. The ones on a progress claim are paid with that claim.'} />
      <h2 className="form-section">Invoices from ABN workers</h2>
      <InvoiceCards list={list} showName empty={status ? 'No invoices here.' : 'No invoices yet. A worker sends one after you approve their hours.'} />
      <h2 className="form-section">Expense claims</h2>
      <ClaimCards list={claims} showName empty={status ? 'No claims here.' : 'No claims yet. Workers and supervisors send them with a receipt.'} />
      <Link to="/expense-categories" className="btn btn--secondary btn--block">Expense categories</Link>
    </div>
  );
}
