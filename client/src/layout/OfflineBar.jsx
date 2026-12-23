// Says when there is no internet, and what still waits to be sent (K4)
import { Link } from 'react-router-dom';
import { useOnline, useOutbox } from '../offline/hooks.js';

export default function OfflineBar() {
  const online = useOnline();
  const items = useOutbox();
  const failed = items.filter((i) => i.status === 'failed').length;
  const waiting = items.length - failed;
  if (online && items.length === 0) return null;
  return (
    <div className="offline-bar" role="status">
      {!online && <span>No internet. You see what was saved last on this device.</span>}
      {waiting > 0 && <Link to="/unsent">{waiting} waiting to be sent</Link>}
      {failed > 0 && <Link to="/unsent" className="warn-text">{failed} not accepted</Link>}
    </div>
  );
}
