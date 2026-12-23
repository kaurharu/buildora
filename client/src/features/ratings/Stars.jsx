// Stars to choose (five radio buttons, so the keyboard works too) and stars to read (H5)
export const PARTS = [['quality', 'Quality'], ['timeliness', 'On time'], ['communication', 'Communication']];

export function StarPicker({ name, label, value, error, onChange }) {
  return (
    <fieldset className="field stars">
      <legend>{label}</legend>
      <div className="stars__row">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={n <= value ? 'star is-on' : 'star'}>
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} aria-label={`${label}: ${n} ${n === 1 ? 'star' : 'stars'}`} />
            <span aria-hidden="true">★</span>
          </label>
        ))}
      </div>
      {error && <p className="field__error">{error}</p>}
    </fieldset>
  );
}

export function Stars({ value }) {
  const full = Math.round(value);
  return <span className="stars-text"><span aria-hidden="true">{'★'.repeat(full)}<span className="stars-text__off">{'★'.repeat(5 - full)}</span> </span>{value}<span className="visually-hidden"> out of 5</span></span>;
}

export function StarLines({ rating }) {
  return <dl className="details">{PARTS.map(([key, label]) => <div key={key}><dt>{label}</dt><dd><Stars value={rating[key]} /></dd></div>)}</dl>;
}
