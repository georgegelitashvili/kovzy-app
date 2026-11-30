import React, { useState, useEffect, useContext, useMemo, useCallback } from 'react';
import axiosInstance from "../../apiConfig/apiRequests";
import { LanguageContext } from '../Language';
import {
  unwrapActionResult,
  isActionOk,
  actionErrorMessage,
  requestErrorMessage,
  isZapioDeliveryOrder,
} from "../../utils/orderActionResponse";
import FinishOrderBody from "./FinishOrderBody";
import { appAlert } from "../../utils/appAlert";
import { emitOrderClosed } from "../../utils/orderEvents";
import eventEmitter from "../../utils/EventEmitter";
import { translate } from "../products/productsUi";

// Deliveron courier statuses that allow finishing the order (unchanged rule).
const FINISH_ALLOWED = [2, -1];

const parseDeliveronData = (raw) => {
  if (raw && typeof raw === "object") return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

export default function OrdersModalContent(props) {
  const [loading, setLoading] = useState(false);
  const [courier, setCourier] = useState(null);
  const { dictionary } = useContext(LanguageContext);

  // Deliveron is on unless the module reported itself off (-2) or unavailable (-4).
  const deliveronOn = props.deliveron?.status !== -2 && props.deliveron?.status !== -4;
  const order = useMemo(
    () => props.orders?.find((item) => item.id == props.itemId) ?? null,
    [props.orders, props.itemId]
  );
  const deliveronOrderId = useMemo(() => {
    if (!deliveronOn) return null;
    return parseDeliveronData(order?.deliveron_data).order_id_deliveron ?? null;
  }, [deliveronOn, order]);

  const checkCourier = useCallback(() => {
    if (!deliveronOrderId) {
      setCourier(null);
      return undefined;
    }
    let cancelled = false;
    setCourier({ state: "checking", text: "" });
    axiosInstance.post(props.options.url_checkOrderStatus, { deliveronOrderId })
      .then((resp) => {
        if (cancelled) return;
        const result = resp?.data?.data ?? {};
        const allowed = FINISH_ALLOWED.includes(Number(result.status));
        setCourier({ state: allowed ? "ready" : "waiting", text: result.content || "" });
      })
      .catch(() => {
        if (!cancelled) setCourier({ state: "error", text: "" });
      });
    return () => {
      cancelled = true;
    };
  }, [deliveronOrderId, props.options?.url_checkOrderStatus]);

  useEffect(() => checkCourier(), [checkCourier]);

  const finishOrder = () => {
    setLoading(true);
    axiosInstance.post(props.options.url_orderPrepared, { Orderid: props.itemId }).then(resp => {
      setLoading(false);
      const result = unwrapActionResult(resp);
      if (isActionOk(result)) {
        // Done: close, confirm with a toast, and take the order off the list now.
        props.hideModal();
        eventEmitter.emit("showToast", {
          type: "success",
          title: translate(dictionary, "orders.finishedToast", "Order #{id} finished", { id: props.itemId }),
        });
        emitOrderClosed(props.itemId);
        return;
      }
      appAlert(dictionary["general.alerts"], actionErrorMessage(result, dictionary), [
        { text: dictionary["okay"], onPress: () => props.hideModal()},
      ], { kind: "error" });
    }).catch((error) => {
      setLoading(false);
      appAlert(dictionary["general.alerts"], requestErrorMessage(error, dictionary), [
        { text: dictionary["okay"], onPress: () => props.hideModal()},
      ], { kind: "error" });
    });
  };

  return (
    <FinishOrderBody
      courier={courier}
      onRecheckCourier={checkCourier}
      zapioDelivery={isZapioDeliveryOrder(order)}
      loading={loading}
      onCancel={props.hideModal}
      onConfirm={finishOrder}
      dictionary={dictionary}
    />
  );
}
