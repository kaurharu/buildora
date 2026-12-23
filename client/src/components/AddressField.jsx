// An address box that suggests real addresses while somebody types. Choosing one gives its parts to onPick;
// typing on by hand always works, also without internet or when an address is not on the map yet.
import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';
import Field from './Field.jsx';

const WAIT_MS = 350;
const MIN_LETTERS = 4;

export default function AddressField({ id, value, onText, onPick, hint, as = 'input', ...props }) {
  const [typed, setTyped] = useState(null); // only what the person types starts a search, not a saved address
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [note, setNote] = useState(null);
  const box = useRef(null);

  useEffect(() => {
    const q = typed?.trim() ?? '';
    if (q.length < MIN_LETTERS) {
      setOpen(false);
      return undefined;
    }
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const found = await api(`/api/v1/addresses?q=${encodeURIComponent(q)}`);
        if (!current) return;
        setItems(found.items);
        setActive(-1);
        setOpen(found.items.length > 0);
        setNote(found.items.length ? null : 'No match found. Keep typing the address by hand.');
      } catch {
        if (!current) return;
        setOpen(false);
        setNote('Suggestions are not available right now. Type the address by hand.');
      }
    }, WAIT_MS);
    return () => { current = false; clearTimeout(timer); };
  }, [typed]);

  const close = () => { setOpen(false); setTyped(null); };
  function pick(address) {
    close();
    setNote(null);
    onPick(address);
  }
  function onKeyDown(e) {
    if (!open) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const by = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (a + by + items.length) % items.length);
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      pick(items[active]);
    } else if (e.key === 'Escape') close();
  }

  const listId = `${id}-suggestions`;
  return (
    <div className="address" ref={box} onBlur={(e) => { if (!box.current.contains(e.relatedTarget)) close(); }}>
      <Field
        {...props} id={id} as={as} value={value} hint={note ?? hint} autoComplete="off" onKeyDown={onKeyDown}
        onChange={(e) => { setTyped(e.target.value); setNote(null); onText(e.target.value); }}
        {...(as === 'input' && { role: 'combobox', 'aria-expanded': open, 'aria-controls': listId, 'aria-autocomplete': 'list', 'aria-activedescendant': open && active >= 0 ? `${listId}-${active}` : undefined })}
      />
      {open && (
        <div className="address__list">
          <ul id={listId} role="listbox" aria-label="Matching addresses">
            {items.map((a, i) => (
              <li key={a.label} id={`${listId}-${i}`} role="option" aria-selected={i === active} className={i === active ? 'is-active' : undefined}
                onMouseDown={(e) => e.preventDefault()} onClick={() => pick(a)}>{a.label}</li>
            ))}
          </ul>
          <div className="address__foot">
            <button type="button" className="link-button small" onMouseDown={(e) => e.preventDefault()} onClick={close}>Not here? Type it by hand</button>
            <span className="muted small">© OpenStreetMap</span>
          </div>
        </div>
      )}
    </div>
  );
}
