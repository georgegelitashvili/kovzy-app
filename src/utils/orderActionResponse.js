/**
 * Helpers for the order action endpoints (acceptOrder, rejectOrder, orderPrepared).
 *
 * The /api/v1/admin wrapper answers `{ data: <result> }`. Older backends always
 * used HTTP 200, even when the action failed; newer ones keep the action's own
 * status (400 for Zapio capture/quote/sync errors). Both are handled: success is
 * read from `result.status`, and a 4xx body is unwrapped by requestErrorMessage.
 */

const ORDER_ACTION_OK = 0;
// Zapio: the courier quote changed. The order was NOT accepted; the server has
// recorded the new cost as seen, so accepting again with the same cost proceeds.
const ZAPIO_PRICE_CHANGED = -15;

const ERROR_TYPE_KEYS = {
  zapio_quote_error: 'orders.zapioQuoteCheckFailed',
  zapio_capture_error: 'orders.zapioCaptureFailed',
  zapio_order_sync_error: 'orders.zapioSyncFailed',
};

const FALLBACK_ERROR = 'Something went wrong. Please try again.';

export function unwrapActionResult(response) {
  const result = response?.data?.data;
  return result && typeof result === 'object' ? result : null;
}

export function isActionOk(result) {
  return Number(result?.status) === ORDER_ACTION_OK;
}

export function isZapioPriceChanged(result) {
  return Number(result?.status) === ZAPIO_PRICE_CHANGED;
}

/** Message for a result whose status is not OK. */
export function actionErrorMessage(result, dictionary) {
  const key = ERROR_TYPE_KEYS[result?.error_type];
  if (key && dictionary?.[key]) {
    return dictionary[key];
  }

  // The server's own text is in its language (often English), not the app's:
  // show the translated message and keep the server text for the logs.
  const serverMessage = [result?.message, result?.errormsg, result?.error].find(
    (value) => typeof value === 'string' && value.trim() !== ''
  );
  if (serverMessage) console.log('[order action] server message:', serverMessage);

  return dictionary?.['orders.actionFailed'] || FALLBACK_ERROR;
}

/**
 * Translated text for a Deliveron reply (deliveronRecheck `data.original`).
 * Deliveron's own text (e.g. "No active courier found") is English, so it is
 * mapped to the app's messages and only logged.
 */
export function deliveronErrorMessage(original, dictionary) {
  const raw = [original?.error, original?.message, original?.content].find(
    (value) => typeof value === 'string' && value.trim() !== ''
  );
  if (raw) console.log('[deliveron] server message:', raw);

  if (original?.content === 'Module is off') {
    return dictionary?.['dv.deliveronModuleOff'] || 'Deliveron module is off';
  }
  const noCourier =
    (Array.isArray(original?.content) && original.content.length === 0) ||
    (typeof raw === 'string' && /courier|კურიერ|курьер/i.test(raw));
  if (noCourier) {
    return dictionary?.['dv.empty'] || 'No active courier found, please try again later.';
  }
  return dictionary?.['dv.orderReject'] || dictionary?.['orders.actionFailed'] || FALLBACK_ERROR;
}

/** Message for a rejected request (network error, HTTP 4xx/5xx). */
export function requestErrorMessage(error, dictionary) {
  // A failed action answered 4xx with `{ data: <result> }` (e.g. a Zapio
  // capture error): use the result so error_type maps to a translated message.
  const result = error?.data?.data;
  if (result && typeof result === 'object' && result.status !== undefined) {
    return actionErrorMessage(result, dictionary);
  }

  // Network / HTTP errors: the translation for the error type (no internet,
  // timeout, server error...), never the raw axios/server text.
  const typeKey = error?.type ? `errors.${error.type}` : null;
  if (typeKey && dictionary?.[typeKey]) {
    return dictionary[typeKey];
  }
  return dictionary?.['orders.actionFailed'] || FALLBACK_ERROR;
}

/**
 * Text for a changed Zapio delivery price. With askToAccept (the -15 reply to
 * an accept) it ends with a question; without it (the check made when the
 * accept dialog opens) it is a plain notice.
 */
export function zapioPriceChangedMessage(result, dictionary, { askToAccept = true } = {}) {
  const cost = result?.delivery_cost ?? result?.provider_cost ?? null;

  const lines = [
    cost
      ? (dictionary?.['orders.zapioDeliveryPriceChangedTo'] || 'The delivery price has changed to :cost.').replace(':cost', cost)
      : dictionary?.['orders.zapioDeliveryPriceChanged'] || 'The delivery price has changed.',
  ];

  if (result?.delivery_price != null) {
    lines.push(`${dictionary?.['orders.deliveryPrice'] || 'Delivery Price'}: ${result.delivery_price}`);
  }
  if (result?.total_cost != null) {
    lines.push(`${dictionary?.['orders.totalcost'] || 'Total'}: ${result.total_cost}`);
  }
  if (askToAccept) {
    lines.push('', dictionary?.['orders.zapioAcceptWithNewPrice'] || 'Accept the order with the new delivery price?');
  }

  return lines.join('\n');
}

/**
 * Same rule as the backend's isZapioDeliveryPendingOrder(): a Zapio delivery
 * (not takeaway) order whose courier quote is checked on accept.
 */
export function isZapioDeliveryOrder(order) {
  if (!order || Number(order.take_away) === 1 || !order.transaction_id) {
    return false;
  }
  const zapio = parseJson(order.zapio_delivery_data);
  return !!(zapio && (zapio.provider || zapio.location_id));
}

/** Default preparation time in whole minutes, or 0 when not configured. */
export function normalizePrepTime(value) {
  const minutes = Number(value);
  return Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : 0;
}

const parseJson = (raw) => {
  if (raw && typeof raw === 'object') {
    return raw;
  }
  if (typeof raw !== 'string' || raw === '') {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

/** Courier tracking URL: Zapio delivery first, then Deliveron. */
export function getOrderTrackLink(item) {
  const zapio = parseJson(item?.zapio_delivery_data);
  if (typeof zapio?.trackLink === 'string' && zapio.trackLink !== '') {
    return zapio.trackLink;
  }

  const deliveron = parseJson(item?.deliveron_data);
  if (typeof deliveron?.trackLink === 'string' && deliveron.trackLink !== '') {
    return deliveron.trackLink;
  }

  return null;
}
