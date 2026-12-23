// The documents a main contractor asks for, each with its state. Seen by both businesses.
import { Link } from 'react-router-dom';
import { documentLine, documentStatus } from './documentText.js';

export default function DocumentList({ items }) {
  return (
    <ul className="sample-list">
      {items.map((d) => {
        const [text, colour] = d.state ? documentStatus(d) : [];
        return (
          <li key={d.key} className="sample-list__row">
            <div>
              <strong>{d.label}</strong>
              {documentLine(d) && <span className="muted small">{documentLine(d)}</span>}
              {d.file && <a className="doc-link small" href={d.file.url} target="_blank" rel="noreferrer">{d.file.name}</a>}
              {d.swmsId && <Link className="doc-link small" to={`/swms/${d.swmsId}`}>Read it</Link>}
              {d.type && !d.file && !d.swmsId && <span className="muted small">No file attached</span>}
            </div>
            {text && <span className={`status-chip status-chip--${colour}`}>{text}</span>}
          </li>
        );
      })}
    </ul>
  );
}
