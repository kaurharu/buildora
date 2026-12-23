// The receipts of a claim or an expense, or the photos of a defect, with adding and removing while that is allowed
import { useRef } from 'react';
import { api } from '../../api/client.js';
import { uploadReceipt } from '../../api/upload.js';

// run(action) shows that it is busy and any error; onChange gets the answer of the API
export default function ReceiptGrid({ receipts, url, canChange, busy, run, onChange, folder = 'receipts', noun = 'receipt', empty = 'No receipt yet. Add one before you send this.' }) {
  const Noun = noun[0].toUpperCase() + noun.slice(1);
  const input = useRef(null);
  const add = (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    run(async () => { for (const file of files) onChange(await uploadReceipt(url, file, folder)); });
  };
  return (
    <>
      {receipts.length === 0 && <p className="muted">{canChange ? empty : `No ${noun}.`}</p>}
      <ul className="photo-grid variation-photos">
        {receipts.map((r, i) => (
          <li key={r.id}>
            <a className="photo-tile receipt-tile" href={r.url} target="_blank" rel="noreferrer">{r.isPdf ? <span>PDF</span> : <img src={r.url} alt={`${Noun} ${i + 1}`} loading="lazy" />}</a>
            {canChange && (
              <button type="button" className="link-button small" disabled={busy} aria-label={`Remove ${noun} ${i + 1}`} onClick={() => run(async () => onChange(await api(`${url}/${folder}/${r.id}`, { method: 'DELETE' })))}>Remove</button>
            )}
          </li>
        ))}
      </ul>
      {canChange && receipts.length < 5 && (
        <>
          <input ref={input} type="file" accept="image/*,application/pdf" multiple hidden onChange={add} data-testid={`${noun}-input`} />
          <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => input.current.click()}>{busy ? 'One moment…' : 'Add photo or PDF'}</button>
        </>
      )}
    </>
  );
}
