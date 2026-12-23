import { formatDay } from './labels.js';

// Progress bar coloured by project health (UI Design: health bar). Colour is never the only signal: the label says it too.
export const HEALTH_HELP = {
  green: 'Progress is within 5 points of where it should be by now.',
  yellow: 'Progress is 6 to 15 points behind where it should be.',
  red: 'Progress is more than 15 points behind, or the target end date has passed.',
};

export function HealthChip({ health }) {
  return <span className={`health-chip health-chip--${health.color}`}>{health.tooEarly ? 'Too early' : health.label}</span>;
}

// The finish at the speed of the last 4 weeks (C4). In a list only a late one is worth a line.
export function Forecast({ forecast: f, detailed = false }) {
  if (!f || (!detailed && !f.stalled && f.lateDays < 7)) return null;
  if (f.stalled) return <p className="warn-text small">No job was finished in the last 4 weeks.</p>;
  const late = `${f.lateDays} ${f.lateDays === 1 ? 'day' : 'days'}`;
  if (!detailed) return <p className="warn-text small">About {late} late at this speed</p>;
  return (
    <p className={`small ${f.lateDays >= 7 ? 'warn-text' : 'muted'}`}>
      At your speed of the last 4 weeks ({f.jobsPerWeek} {f.jobsPerWeek === 1 ? 'job' : 'jobs'} a week), you finish around {formatDay(f.finish)}
      {f.lateDays > 0 ? `, ${late} after the target.` : ', in time for the target.'}
    </p>
  );
}

export default function HealthBar({ progressPct, health, detailed = false }) {
  return (
    <div className="health">
      <div className="health__top">
        <strong>{progressPct}% complete</strong>
        <HealthChip health={health} />
      </div>
      <div
        className={`health__track health__track--${health.color}`}
        role="progressbar"
        aria-valuenow={progressPct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${progressPct}% complete, ${health.tooEarly ? 'too early to measure' : health.label}`}
      >
        <div className="health__fill" style={{ width: `${progressPct}%` }} />
        {!health.tooEarly && <div className="health__expected" style={{ left: `${health.expectedPct}%` }} title="Where it should be by today" />}
      </div>
      {detailed && (
        <p className="muted small">
          {health.tooEarly
            ? 'Too early to measure: the project has not started, has no jobs yet, or less than 10% of its time has passed.'
            : `Expected by today: ${health.expectedPct}%. ${HEALTH_HELP[health.color]}`}
        </p>
      )}
    </div>
  );
}
