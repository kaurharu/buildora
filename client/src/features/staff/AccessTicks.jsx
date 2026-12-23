// The tick list of an Admin or a supervisor: every item of their menu, and for a supervisor the orders of each project
import { ticksFor } from '../../config/access.js';

const flip = (list, key) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);

export default function AccessTicks({ role, areas, onAreas, projects, orderIds = [], onOrderIds, disabled }) {
  const groups = ticksFor(role);
  const all = groups.flatMap((g) => g.items.map((i) => i.key));
  const check = (key, label, checked, onChange) => (
    <label key={key} className="check"><input type="checkbox" checked={checked} disabled={disabled} onChange={onChange} /><span>{label}</span></label>
  );
  return (
    <>
      {!disabled && (
        <p>
          <button type="button" className="link-button" onClick={() => onAreas(all)}>Tick all</button>{' · '}
          <button type="button" className="link-button" onClick={() => onAreas([])}>Clear all</button>
        </p>
      )}
      {groups.map((g) => (
        <fieldset key={g.group} className="access-group">
          <legend>{g.group}</legend>
          <div className="check-grid">{g.items.map((i) => check(i.key, i.label, areas.includes(i.key), () => onAreas(flip(areas, i.key))))}</div>
        </fieldset>
      ))}
      {role === 'supervisor' && (
        <fieldset className="access-group">
          <legend>Orders and supplier emails</legend>
          {projects?.length > 0 ? (
            <>
              <p className="muted small">Tick the projects where they can see and make orders, with the emails to suppliers.</p>
              <div className="check-grid">{projects.map((p) => check(p.id, p.name, orderIds.includes(p.id), () => onOrderIds(flip(orderIds, p.id))))}</div>
            </>
          ) : <p className="muted small">They do not see orders. You can allow it for each project after you add them to one.</p>}
        </fieldset>
      )}
    </>
  );
}
