// The documents a main contractor asks for, each with its state. Seen by both businesses.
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
              {d.type && !d.file && <span className="muted small">No file attached</span>}
            </div>
            {text && <span className={`status-chip status-chip--${colour}`}>{text}</span>}
          </li>
        );
      })}
    </ul>
  );
}
