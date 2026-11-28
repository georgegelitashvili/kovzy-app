import React, { useContext } from "react";
import { canEditOrder } from "../../utils/canEditOrder";
import OrderCardActions from "./OrderCardActions";
import OrderCardFrame, { orderStatusChip } from "./OrderCardFrame";
import { LanguageContext } from "../Language";

const OrderCard = (props) => {
  const {
    item,
    currency = '',
    isOpen = false,
    fees = [],
    scheduled = {},
    orderData = [],
    detailsLoading = false,
    onToggle,
    onAccept,
    onDelay,
    onSchedule,
    onReject,
    onEdit,
    loading = false,
    highlighted = false,
    rejectRestricted = false,
  } = props;
  const { dictionary } = useContext(LanguageContext);

  const showEdit = canEditOrder(item) && typeof onEdit === 'function';
  const isScheduled = item.take_away
    ? !!scheduled?.scheduled_takeaway
    : !!scheduled?.scheduled_delivery;
  const showDelay = item.delivery_scheduled != null && isScheduled && typeof onDelay === 'function';
  // Only show Schedule when admin scheduled-orders setting is enabled for this order type.
  const showSchedule = isScheduled && typeof onSchedule === 'function';

  return (
    <OrderCardFrame
      item={item}
      currency={currency}
      fees={fees}
      isOpen={isOpen}
      onToggle={onToggle}
      orderData={orderData}
      detailsLoading={detailsLoading}
      disabled={loading}
      highlighted={highlighted}
      statusChip={orderStatusChip(item.status ?? 0, dictionary)}
    >
      <OrderCardActions
        loading={loading}
        showEdit={showEdit}
        showSchedule={showSchedule}
        showDelay={showDelay}
        onAccept={() => onAccept(item.id, item.take_away)}
        onReject={() => onReject(item.id)}
        rejectRestricted={rejectRestricted}
        onEdit={() => onEdit(item)}
        onSchedule={() => onSchedule(item.id)}
        onDelay={() => onDelay(item.id, item.delivery_scheduled)}
      />
    </OrderCardFrame>
  );
};

// Orders are flat API rows, so comparing their fields catches every change
// (address, comment, status...) while a poll that returns the same data, as
// new objects, doesn't re-render the card.
const shallowEqual = (a, b) => {
  if (a === b) return true;
  if (!a || !b) return false;
  const keysA = Object.keys(a);
  if (keysA.length !== Object.keys(b).length) return false;
  return keysA.every((key) => a[key] === b[key]);
};

function arePropsEqual(prev, next) {
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
  for (const key of keys) {
    if (key === 'item') {
      if (!shallowEqual(prev.item, next.item)) return false;
    } else if (prev[key] !== next[key]) {
      return false;
    }
  }
  return true;
}

export default React.memo(OrderCard, arePropsEqual);
