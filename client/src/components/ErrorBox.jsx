export default function ErrorBox({ title, children }) {
  if (!title) return null;
  return (
    <div className="error-box" role="alert">
      <span className="error-box__icon" aria-hidden="true">⚠</span>
      <div>
        <strong>{title}</strong>
        {children && <p>{children}</p>}
      </div>
    </div>
  );
}
