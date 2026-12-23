// A worker's own papers in one place (3.21): documents, and the way to licences and payslips
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import PersonDocuments from './PersonDocuments.jsx';

export default function MyDocumentsPage() {
  const { user } = useAuth();
  const isAbn = user.employeeType === 'abn';
  return (
    <div className="screen narrow">
      <h1>My documents</h1>
      <PersonDocuments />
      <section className="card">
        <h2 className="card__title">Kept in other places</h2>
        <ul className="plain-list">
          <li><Link to="/profile?tab=licences">{isAbn ? 'My licences, tickets and insurance' : 'My licences and tickets'}</Link></li>
          {isAbn ? <li><Link to="/profile?tab=business">My ABN and business details</Link></li> : <li><Link to="/payslips">My payslips</Link></li>}
        </ul>
      </section>
    </div>
  );
}
