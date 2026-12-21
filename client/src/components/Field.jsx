// Labelled text input with an optional hint and error message
export default function Field({ id, label, hint, error, optional, as = 'input', ...props }) {
  const Tag = as;
  return (
    <div className="field">
      <label htmlFor={id}>
        {label} {optional && <span className="muted">(optional)</span>}
      </label>
      <Tag id={id} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} {...props} />
      {hint && !error && <p className="field__hint">{hint}</p>}
      {error && <p className="field__error" id={`${id}-error`}>{error}</p>}
    </div>
  );
}
