// Choose receipts or photos before something new is saved; they are uploaded after that
import { useRef } from 'react';
import { useToast } from '../../components/Toast.jsx';

const MAX_RECEIPTS = 5;

export default function ReceiptPicker({ files, onChange, error, disabled, title = 'Receipt', noun = 'receipt' }) {
  const toast = useToast();
  const input = useRef(null);
  function choose(e) {
    const chosen = [...e.target.files];
    e.target.value = '';
    if (files.length + chosen.length > MAX_RECEIPTS) toast(`You can add up to ${MAX_RECEIPTS} ${noun}s`);
    onChange([...files, ...chosen].slice(0, MAX_RECEIPTS));
  }
  return (
    <section className="card">
      <h2 className="card__title">{title}</h2>
      <input ref={input} type="file" accept="image/*,application/pdf" multiple hidden onChange={choose} data-testid={`${noun}-input`} />
      <ul className="sample-list">
        {files.map((f, i) => (
          <li key={i} className="sample-list__row"><span className="receipt-name">{f.name}</span>
            <button type="button" className="link-button small" disabled={disabled} aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((x) => x !== f))}>Remove</button></li>
        ))}
      </ul>
      <button type="button" className="btn btn--secondary" disabled={disabled || files.length >= MAX_RECEIPTS} onClick={() => input.current.click()}>Add photo or PDF</button>
      {error && <p className="field__error">{error}</p>}
    </section>
  );
}
