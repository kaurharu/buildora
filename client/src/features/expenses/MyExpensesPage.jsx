// My Expenses (F11): what this worker paid for from their own pocket
import { Link } from 'react-router-dom';
import { usePages } from '../../hooks/usePages.js';
import ClaimCards from './ClaimCards.jsx';

export default function MyExpensesPage() {
  const list = usePages('/api/v1/expense-claims');
  return (
    <div className="screen narrow">
      <div className="screen__head screen__head--split">
        <h1>My Expenses</h1>
        <Link className="btn btn--primary" to="/expense-claims/new">+ New claim</Link>
      </div>
      <ClaimCards list={list} empty="No claims yet. Did you buy something for a project with your own money? Claim it here." />
    </div>
  );
}
