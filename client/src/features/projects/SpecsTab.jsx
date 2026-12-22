// Specification (1.4 to 1.6): area and dimensions, then interior and exterior items by category.
// The owner and Office Admin edit; everyone else on the project reads it.
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import SpecTemplates from './SpecTemplates.jsx';

const DIMENSIONS = [
  ['landAreaM2', 'Land area', 'm²'], ['floorAreaM2', 'Floor area', 'm²'], ['frontageM', 'Frontage', 'm'], ['depthM', 'Depth', 'm'],
  ['storeys', 'Storeys', ''], ['bedrooms', 'Bedrooms', ''], ['bathrooms', 'Bathrooms', ''], ['carSpaces', 'Car spaces', ''],
];
export const SPEC_CATEGORIES = {
  interior: ['Flooring', 'Kitchen', 'Bathroom', 'Laundry', 'Walls and ceilings', 'Doors and hardware', 'Lighting and electrical', 'Joinery', 'Paint', 'Other'],
  exterior: ['Roof', 'Walls and cladding', 'Windows', 'Garage door', 'Driveway and paths', 'Fencing', 'Landscaping', 'Paint', 'Other'],
};

export default function SpecsTab({ data }) {
  const toast = useToast();
  const projectId = data.project.id;
  const specs = useLoad(() => api(`/api/v1/projects/${projectId}/specs`), [projectId]);

  async function call(path, method, body) {
    try {
      specs.setData(await api(path, { method, body }));
      return true;
    } catch (err) {
      toast(err.message);
      return err;
    }
  }

  if (specs.loading && !specs.data) return <p className="muted">Loading specification…</p>;
  if (specs.error) return <div className="card empty"><strong>{specs.error.message}</strong></div>;
  const { dimensions, items, canEdit } = specs.data;

  return (
    <div>
      <Dimensions key={JSON.stringify(dimensions)} dimensions={dimensions} canEdit={canEdit} onSave={(body) => call(`/api/v1/projects/${projectId}/dimensions`, 'PUT', body)} />
      {['interior', 'exterior'].map((side) => (
        <SpecSide key={side} side={side} items={items.filter((i) => i.side === side)} canEdit={canEdit}
          onAdd={(body) => call(`/api/v1/projects/${projectId}/spec-items`, 'POST', body)}
          onDelete={(id) => call(`/api/v1/spec-items/${id}`, 'DELETE')} />
      ))}
      {canEdit && <SpecTemplates projectId={projectId} hasItems={items.length > 0} onApplied={specs.setData} />}
    </div>
  );
}

function Dimensions({ dimensions, canEdit, onSave }) {
  const [form, setForm] = useState(() => Object.fromEntries(DIMENSIONS.map(([k]) => [k, dimensions[k] ?? ''])));
  const [errors, setErrors] = useState({});
  const filled = DIMENSIONS.filter(([k]) => dimensions[k] != null);

  if (!canEdit) {
    return (
      <div className="card">
        <h2 className="card__title">Area and dimensions</h2>
        {filled.length === 0 ? <p className="muted">Not recorded yet.</p> : (
          <dl className="details">
            {filled.map(([k, label, unit]) => <div key={k}><dt>{label}</dt><dd>{dimensions[k]} {unit}</dd></div>)}
          </dl>
        )}
      </div>
    );
  }

  async function save(e) {
    e.preventDefault();
    setErrors({});
    const result = await onSave(form);
    if (result === true) return;
    setErrors(result?.fields || {});
  }

  return (
    <form className="card" onSubmit={save} noValidate>
      <h2 className="card__title">Area and dimensions</h2>
      <div className="spec-grid">
        {DIMENSIONS.map(([k, label, unit]) => (
          <Field key={k} id={`dim-${k}`} label={unit ? `${label} (${unit})` : label} optional inputMode="decimal" value={form[k]}
            onChange={(e) => setForm({ ...form, [k]: e.target.value })} error={errors[k]} />
        ))}
      </div>
      <button className="btn btn--primary" type="submit">Save dimensions</button>
    </form>
  );
}

function SpecSide({ side, items, canEdit, onAdd, onDelete }) {
  const categories = SPEC_CATEGORIES[side];
  const [category, setCategory] = useState(categories[0]);
  const [description, setDescription] = useState('');
  const title = side === 'interior' ? 'Interior specification' : 'Exterior specification';
  const groups = [...new Set(items.map((i) => i.category))];

  async function add(e) {
    e.preventDefault();
    if (!description.trim()) return;
    if ((await onAdd({ side, category, description: description.trim() })) === true) setDescription('');
  }

  return (
    <section className="card">
      <h2 className="card__title">{title}</h2>
      {items.length === 0 && <p className="muted">{canEdit ? 'Add finishes and fittings, like flooring or tapware.' : 'Not recorded yet.'}</p>}
      {groups.map((g) => (
        <div key={g} className="spec-group">
          <h3 className="spec-group__title">{g}</h3>
          <ul className="jobs">
            {items.filter((i) => i.category === g).map((i) => (
              <li key={i.id} className="job">
                <span className="job__check">{i.description}</span>
                {canEdit && <button type="button" className="btn btn--link danger-link" aria-label={`Delete ${g}: ${i.description}`} onClick={() => onDelete(i.id)}>Delete</button>}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {canEdit && (
        <form className="spec-add" onSubmit={add}>
          <select aria-label={`${title} category`} className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
          <div className="inline-form grow">
            <input aria-label={`New ${side} item`} placeholder="For example: engineered oak, 14 mm" value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
            <button className="btn btn--secondary" type="submit" disabled={!description.trim()}>Add</button>
          </div>
        </form>
      )}
    </section>
  );
}
