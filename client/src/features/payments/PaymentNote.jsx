// What the reader needs to know first when a payment is paid, late or refused
import { formatDay } from '../projects/labels.js';

export default function PaymentNote({ item }) {
  if (item.status === 'paid') return <div className="info-box"><div><strong>Paid on {formatDay(item.paidOn)}</strong><br />Reference: {item.reference}</div></div>;
  if (item.status === 'delayed') return <div className="info-box"><div><strong>Payment delayed. Now expected on {formatDay(item.expectedOn)}</strong><br />Reason: {item.reason}</div></div>;
  if (item.status === 'rejected') return <div className="info-box"><div><strong>Rejected on {formatDay(item.rejectedOn)}</strong><br />Reason: {item.reason}</div></div>;
  return null;
}
