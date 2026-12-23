// Shared fields for New project and Edit details (FR-PRJ-01, 02)
import AddressField from '../../components/AddressField.jsx';
import Field from '../../components/Field.jsx';
import LocationPicker from '../map/LocationPicker.jsx';
import { STATES, PROPERTY_TYPES, NCC_CLASSES } from './labels.js';

export const emptyProject = {
  name: '', street: '', suburb: '', state: '', postcode: '', propertyType: '', nccClass: '',
  startDate: '', targetEndDate: '', notes: '', crewNeeded: '', latitude: '', longitude: '', geofenceM: 150,
};

export const fromProject = (p) =>
  Object.fromEntries(Object.keys(emptyProject).map((k) => [k, p[k] ?? '']));

function SelectField({ id, label, value, onChange, error, options, optional }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label} {optional && <span className="muted">(optional)</span>}</label>
      <select id={id} className="select select--block" value={value} onChange={onChange} aria-invalid={error ? true : undefined}>
        <option value="">Choose…</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {error && <p className="field__error">{error}</p>}
    </div>
  );
}

export default function ProjectFields({ form, setForm, errors }) {
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  // A chosen address fills the fields under it and puts the pin on the map
  const pick = (a) => setForm((f) => ({
    ...f, street: a.street, suburb: a.suburb, state: a.state ?? '', postcode: a.postcode ?? '',
    ...(a.latitude != null && a.longitude != null && { latitude: a.latitude, longitude: a.longitude }),
  }));
  return (
    <>
      <Field id="name" label="Project name" value={form.name} onChange={set('name')} error={errors.name} hint="For example the street address, like 12 Wattle St" />
      <h2 className="form-section">Site address</h2>
      <AddressField id="street" label="Street" optional value={form.street} error={errors.street} hint="Start typing and choose the address. The rest fills itself."
        onText={(street) => setForm((f) => ({ ...f, street }))} onPick={pick} />
      <Field id="suburb" label="Suburb" optional value={form.suburb} onChange={set('suburb')} error={errors.suburb} />
      <div className="row">
        <SelectField id="state" label="State" optional value={form.state} onChange={set('state')} error={errors.state} options={STATES.map((s) => [s, s])} />
        <Field id="postcode" label="Postcode" optional inputMode="numeric" maxLength={4} value={form.postcode} onChange={set('postcode')} error={errors.postcode} />
      </div>
      <LocationPicker form={form} setForm={setForm} error={errors.latitude || errors.longitude} />
      <Field id="geofenceM" label="Clock-in area, in metres" type="number" min={50} max={1000} value={form.geofenceM} onChange={set('geofenceM')} error={errors.geofenceM}
        hint="How close to the pin workers must be to clock in. The shaded circle on the map shows it." />
      <h2 className="form-section">Dates</h2>
      <div className="row">
        <Field id="startDate" label="Start date" type="date" value={form.startDate} onChange={set('startDate')} error={errors.startDate} />
        <Field id="targetEndDate" label="Target end date" type="date" value={form.targetEndDate} onChange={set('targetEndDate')} error={errors.targetEndDate} />
      </div>
      <h2 className="form-section">About the build</h2>
      <SelectField id="propertyType" label="Property type" optional value={form.propertyType} onChange={set('propertyType')} error={errors.propertyType} options={Object.entries(PROPERTY_TYPES)} />
      <SelectField id="nccClass" label="NCC building class" optional value={form.nccClass} onChange={set('nccClass')} error={errors.nccClass} options={NCC_CLASSES.map((c) => [c, `Class ${c}`])} />
      <Field id="crewNeeded" label="Crew needed" optional type="number" min={0} max={999} value={form.crewNeeded} onChange={set('crewNeeded')} error={errors.crewNeeded} />
      <Field id="notes" label="Notes" optional as="textarea" rows={3} value={form.notes} onChange={set('notes')} error={errors.notes} hint="Only your staff see notes. Clients never do." />
    </>
  );
}
