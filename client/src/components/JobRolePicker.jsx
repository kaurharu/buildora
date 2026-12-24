// Job roles of an employee: a list to search and tick, as many as fit. The chosen ones show on top.
import { useState } from 'react';
import { api } from '../api/client.js';
import { useLoad } from '../hooks/useLoad.js';

export default function JobRolePicker({ value, onChange, error }) {
  const { data, error: loadError } = useLoad(() => api('/api/v1/job-roles'), []);
  const [q, setQ] = useState('');
  const flip = (name) => onChange(value.includes(name) ? value.filter((n) => n !== name) : [...value, name]);

  const text = q.trim().toLowerCase();
  const found = (data?.items ?? []).filter((r) => `${r.name} ${r.group}`.toLowerCase().includes(text));
  const groups = [...new Set(found.map((r) => r.group))];

  return (
    <fieldset className="field role-picker">
      <legend>Job roles <span className="muted">(optional)</span></legend>
      {value.length > 0 && (
        <div className="chips-select">
          {value.map((name) => (
            <button key={name} type="button" className="chip-toggle is-on" aria-label={`Remove ${name}`} onClick={() => flip(name)}>{name} ✕</button>
          ))}
        </div>
      )}
      <input className="search" type="search" placeholder="Search, for example carpenter" aria-label="Search job roles" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); /* do not send the form */ }} />
      <div className="role-picker__list">
        {groups.map((g) => (
          <fieldset key={g} className="access-group">
            <legend>{g}</legend>
            {found.filter((r) => r.group === g).map((r) => (
              <label key={r.name} className="check"><input type="checkbox" checked={value.includes(r.name)} onChange={() => flip(r.name)} /><span>{r.name}</span></label>
            ))}
          </fieldset>
        ))}
        {data && found.length === 0 && <p className="muted small">No role with this name. You can type it as the job title in Employees.</p>}
        {loadError && <p className="field__error">{loadError.message}</p>}
      </div>
      {error ? <p className="field__error">{error}</p> : <p className="field__hint">Tick everything this person does.</p>}
    </fieldset>
  );
}
