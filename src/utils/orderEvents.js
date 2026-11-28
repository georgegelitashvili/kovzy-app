import eventEmitter from "./EventEmitter";

/**
 * An order was finished or rejected in a popup: the lists drop it at once
 * (and reload) instead of waiting for their next refresh. Payload: { orderId }.
 */
export const ORDER_CLOSED_EVENT = "orderClosed";

export function emitOrderClosed(orderId) {
  if (orderId != null) eventEmitter.emit(ORDER_CLOSED_EVENT, { orderId });
}
