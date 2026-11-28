/**
 * "Show this order in Accepted" requests, made right after an order is accepted.
 * The accepted list picks the request up once it has reloaded with the order.
 */
const MAX_AGE_MS = 60 * 1000;
let pending = null;
const listeners = new Set();

/** req: { orderId, kind: "online" | "qr" } */
export function requestShowAccepted(req) {
  if (req?.orderId == null) return;
  pending = { orderId: req.orderId, kind: req.kind, at: Date.now() };
  listeners.forEach((listener) => listener());
}

export function peekShowAccepted() {
  if (pending && Date.now() - pending.at > MAX_AGE_MS) pending = null;
  return pending;
}

export function clearShowAccepted(req) {
  if (pending === req) pending = null;
}

export function subscribeShowAccepted(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
