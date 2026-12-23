import { Link } from 'react-router-dom';
import { dueText, KINDS, stateChip, stateLabel } from './checkText.js';

export default function CheckRows({ items, showAsset = false }) {
  return (
    <ul className="sample-list">
      {items.map((k) => (
        <li key={k.id} className="sample-list__row">
          <div>
            <Link to={`/asset-checks/${k.id}`}>{k.title}</Link>
            {showAsset && <span className="small">{k.assetNumber} {k.assetName}</span>}
            <span className="muted small">{KINDS[k.kind]} · {dueText(k)}</span>
          </div>
          <span className={`status-chip status-chip--${stateChip[k.state]}`}>{stateLabel(k)}</span>
        </li>
      ))}
    </ul>
  );
}
