// WHS (work health and safety): the way into every safety screen of the office
import { Link } from 'react-router-dom';

const ITEMS = [
  ['/swms', 'SWMS library', 'How to do dangerous work safely, and who signed it'],
  ['/toolbox-talks', 'Toolbox talks', 'Short safety meetings on site, with signatures and a photo'],
  ['/incidents', 'Incidents', 'What went wrong, and what stops it from happening again'],
  ['/inductions', 'Site inductions', 'The rules of each site, and who signed them'],
  ['/whs/records', 'Records of a project', 'Everything together, also of closed projects, and as a PDF'],
];

export default function WhsPage() {
  return (
    <div className="screen narrow">
      <h1>WHS</h1>
      <p className="muted">Work health and safety</p>
      <ul className="list">
        {ITEMS.map(([path, title, text]) => (
          <li key={path}><Link to={path} className="list-card"><div className="list-card__main"><strong>{title}</strong><span className="muted">{text}</span></div></Link></li>
        ))}
      </ul>
    </div>
  );
}
