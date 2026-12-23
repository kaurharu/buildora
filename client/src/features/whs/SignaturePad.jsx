// Sign with a finger or the mouse. The value is an SVG path in a box of 300 by 120, so it stays sharp and very small.
import { useRef } from 'react';

const W = 300;
const H = 120;
const MAX = 20000; // the server refuses longer ones

export function Signature({ path, name }) {
  return <svg className="signature" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Signature of ${name}`}><path d={path} /></svg>;
}

export default function SignaturePad({ value, onChange, error }) {
  const line = useRef(null); // the line that is being drawn: not saved before it has two points
  const point = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const place = (v, start, size, max) => Math.min(max, Math.max(0, Math.round(((v - start) / (size || max)) * max)));
    return `${place(e.clientX, box.left, box.width, W)} ${place(e.clientY, box.top, box.height, H)}`;
  };
  function down(e) {
    e.preventDefault();
    line.current = { before: value, last: point(e), text: `M${point(e)}` };
    e.currentTarget.setPointerCapture?.(e.pointerId); // keeps drawing when the finger leaves the box
  }
  function move(e) {
    const l = line.current;
    if (!l) return;
    const next = point(e);
    if (next === l.last || l.before.length + l.text.length > MAX - 20) return;
    l.last = next;
    l.text += `L${next}`;
    onChange(l.before + l.text);
  }
  const up = () => { line.current = null; };
  return (
    <div className="field">
      <span className="field__label" id="signature-label">Signature</span>
      <svg className={`signature signature--pad${error ? ' is-wrong' : ''}`} viewBox={`0 0 ${W} ${H}`} role="application" aria-labelledby="signature-label" data-testid="signature-pad"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><path d={value} /></svg>
      {error ? <p className="field__error">{error}</p> : <p className="field__hint">Sign in the box with your finger or the mouse.</p>}
      {value && <button type="button" className="link-button small" onClick={() => onChange('')}>Clear</button>}
    </div>
  );
}
