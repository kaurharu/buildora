// Record what arrived (E8). Everything starts as "all received", so a good delivery takes a photo and one tap.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { resizePhoto, uploadDocket } from '../../api/upload.js';
import { add, mine, remove, sync } from '../../offline/outbox.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { quantityText } from './orderText.js';

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD

function DeliveryForm({ order }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [deliveredOn, setDeliveredOn] = useState(order.deliveredOn || today());
  const [notes, setNotes] = useState(order.deliveryNotes || '');
  const [items, setItems] = useState(order.items.map((i) => ({
    ...i, received: quantityText(i.received ?? i.quantity), damaged: quantityText(i.damaged ?? 0), open: i.received !== null && (Number(i.received) !== Number(i.quantity) || Number(i.damaged) > 0),
  })));
  const [photo, setPhoto] = useState(null); // { file, preview, fileId once uploaded }
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const change = (index, values) => setItems((list) => list.map((i, n) => (n === index ? { ...i, ...values } : i)));

  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.preview); }, [photo?.preview]); // eslint-disable-line react-hooks/exhaustive-deps

  function choose(e) {
    const file = e.target.files[0];
    e.target.value = ''; // so the same file can be chosen again after an error
    if (file) setPhoto({ file, preview: URL.createObjectURL(file) });
  }

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    const requestId = crypto.randomUUID();
    const body = { replaces: order.deliveryRequestId ?? null, deliveredOn, notes, items: items.map(({ materialId, received, damaged }) => ({ materialId, received, damaged })) };
    // An earlier one that still waits is replaced by this one
    const older = mine().filter((i) => i.kind === 'delivery' && i.data.orderId === order.id);
    let fileId = photo?.fileId ?? null;
    try {
      let docketFileId = photo?.fileId ?? null;
      if (photo && !docketFileId) {
        docketFileId = await uploadDocket(order.id, photo.file);
        fileId = docketFileId;
        setPhoto((p) => ({ ...p, fileId: docketFileId })); // a second try does not upload it again
      }
      await api(`/api/v1/orders/${order.id}/delivery`, {
        method: 'PUT',
        body: { ...body, requestId, docketFileId },
      });
      for (const i of older) await remove(i.id);
      toast(`${order.number}: delivery saved`);
      navigate(`/orders/${order.id}`, { replace: true });
    } catch (err) {
      if (err.code === 'NETWORK_ERROR') {
        try {
          await add({ id: requestId, kind: 'delivery', title: `Delivery of ${order.number}`, data: { ...body, orderId: order.id }, file: photo && await resizePhoto(photo.file), fileId });
          for (const i of older) await remove(i.id);
          toast(`${order.number}: saved on this phone. Sent when you have internet.`);
          navigate(`/orders/${order.id}`, { replace: true });
          sync();
          return;
        } catch {
          // no space on the phone: say that there is no internet, and keep the form
        }
      }
      setErrors(err.fields || {});
      setMessage(err.message);
      setBusy(false);
    }
  }

  const shown = photo?.preview || order.docketUrl;
  return (
    <form onSubmit={save} noValidate>
      <ErrorBox title={message} />
      <section className="card">
        <h2 className="card__title">Docket photo</h2>
        {shown && <img className="photo-large" src={shown} alt="Delivery docket" />}
        <label className={`btn btn--secondary file-button${busy ? ' is-busy' : ''}`}>
          {shown ? 'Change photo' : 'Add docket photo'}
          <input type="file" className="visually-hidden" accept="image/*" disabled={busy} onChange={choose} />
        </label>
      </section>

      <section className="card">
        <h2 className="card__title">What arrived</h2>
        {items.map((i, n) => (
          <div className="arrival" key={i.materialId}>
            <label className="check">
              <input type="checkbox" checked={!i.open}
                onChange={(e) => change(n, e.target.checked ? { open: false, received: quantityText(i.quantity), damaged: '0' } : { open: true })} />
              <span>All {quantityText(i.quantity)} {i.unit} of {i.name}, in good condition</span>
            </label>
            {i.open && (
              <div className="arrival__amounts">
                <Field id={`received-${n}`} label={`Received (${i.unit})`} aria-label={`Received ${i.name}`} inputMode="decimal" value={i.received}
                  error={errors[`items.${n}.received`]} onChange={(e) => change(n, { received: e.target.value })} />
                <Field id={`damaged-${n}`} label="Of those, damaged" aria-label={`Damaged ${i.name}`} inputMode="decimal" value={i.damaged}
                  error={errors[`items.${n}.damaged`]} onChange={(e) => change(n, { damaged: e.target.value })} />
              </div>
            )}
          </div>
        ))}
      </section>

      <section className="card">
        <Field id="deliveredOn" label="Arrived on" type="date" max={today()} value={deliveredOn} error={errors.deliveredOn} onChange={(e) => setDeliveredOn(e.target.value)} />
        <Field id="notes" label="Notes" optional as="textarea" rows={3} value={notes} error={errors.notes} onChange={(e) => setNotes(e.target.value)} />
      </section>
      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save delivery'}</button>
    </form>
  );
}

export default function DeliveryPage() {
  const { id } = useParams();
  const { data, error } = useLoad(() => api(`/api/v1/orders/${id}`), [id]);
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  return (
    <div className="screen narrow">
      <Link to={`/orders/${id}`} className="back-link">‹ {data.order.number}</Link>
      <h1>Record delivery</h1>
      <p className="muted">{data.order.supplierName} · {data.order.projectName}</p>
      <DeliveryForm key={id} order={data.order} />
    </div>
  );
}
