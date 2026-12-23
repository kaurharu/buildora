// The budget heading of one order (E9)
import CostCodePicker from '../../components/CostCodePicker.jsx';

export default function OrderCostCode({ order, onChange }) {
  return <CostCodePicker path={`/api/v1/orders/${order.id}/cost-code`} costCodeId={order.costCodeId} costCode={order.costCode} onChange={(res) => onChange(res.order)} />;
}
