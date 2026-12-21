// Simplified Buildora mark (sun and roof), used until the clean logo export is ready.
export default function BrandMark({ size = 32, onDark = false }) {
  const roof = onDark ? 'var(--cream-50)' : 'var(--teal-800)';
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M7 15 A9 9 0 0 1 25 15 Z" fill="var(--sun-400)" />
      <path
        d="M16 2.5 V5.5 M6.5 6.5 L8.6 8.6 M25.5 6.5 L23.4 8.6 M2.5 15 H5 M27 15 H29.5"
        stroke="var(--sun-400)" strokeWidth="2.2" strokeLinecap="round"
      />
      <path d="M3 19 L16 11 L29 19" fill="none" stroke={roof} strokeWidth="2.8" strokeLinejoin="round" />
      <path d="M7 17.5 V29 H25 V17.5" fill="none" stroke={roof} strokeWidth="2.8" />
      <rect x="17.5" y="20" width="4.5" height="9" fill="var(--coral-500)" />
      <rect x="10" y="20.5" width="4.2" height="4.2" fill={onDark ? 'var(--coral-500)' : 'var(--teal-800)'} />
    </svg>
  );
}
