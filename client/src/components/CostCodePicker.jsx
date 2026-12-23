// The budget heading of one order (E9) or one subcontractor job (CR-06). It can change at any step; nobody outside sees it.
// path is the address that saves it, costCode the name to show.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useToast } from './Toast.jsx';

export default function CostCodePicker({ path, costCodeId, costCode, onChange }) {
  const toast = useToast();
  const [codes, setCodes] = useState(null); // null: not changing it

  // The list is loaded only when someone wants to change the code
  async function open() {
    try {
      const { items } = await api('/api/v1/cost-codes');
      setCodes(items.filter((c) => c.status === 'active' || c.id === costCodeId));
    } catch (err) {
      toast(err.message);
    }
  }

  async function choose(chosen) {
    try {
      const res = await api(path, { method: 'PUT', body: { costCodeId: chosen } });
      setCodes(null);
      onChange(res);
    } catch (err) {
      toast(Object.values(err.fields || {})[0] || err.message);
    }
  }

  if (codes?.length === 0) return <Link to="/cost-codes">Add your cost codes first</Link>;
  if (codes) {
    return (
      <select className="select select--block" aria-label="Cost code" autoFocus value={costCodeId || ''} onChange={(e) => choose(e.target.value)}>
        <option value="">No cost code</option>
        {codes.map((c) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}
      </select>
    );
  }
  return (
    <>
      {costCode && <>{costCode}<br /></>}
      <button type="button" className="link-button small" onClick={open}>{costCode ? 'Change cost code' : 'Choose a cost code'}</button>
    </>
  );
}
