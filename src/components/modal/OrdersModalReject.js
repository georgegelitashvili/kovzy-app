import React, { useState, useEffect, useContext, useMemo } from 'react';
import axiosInstance from "../../apiConfig/apiRequests";
import { LanguageContext } from '../Language';
import { unwrapActionResult, isActionOk, actionErrorMessage, requestErrorMessage } from "../../utils/orderActionResponse";
import RejectOrderBody from "./RejectOrderBody";
import { appAlert } from "../../utils/appAlert";
import { emitOrderClosed } from "../../utils/orderEvents";
import eventEmitter from "../../utils/EventEmitter";
import { translate } from "../products/productsUi";

const NO_PHONE = "not provided";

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
  const [orderData, setOrderData] = useState({});
  const [loading, setLoading] = useState(false);
  const { dictionary } = useContext(LanguageContext);

  // Deliveron is on unless the module reported itself off (-2) or unavailable (-4).
  const deliveronOn = props.deliveron?.status !== -2 && props.deliveron?.status !== -4;
  const order = useMemo(
    () => props.orders?.find((item) => item.id == props.itemId) ?? null,
    [props.orders, props.itemId]
  );
  const deliveronData = useMemo(() => parseDeliveronData(order?.deliveron_data), [order]);
  const courierBooked = deliveronOn && !!deliveronData.order_id_deliveron;

  const rejectOrder = () => {
    setLoading(true);
    axiosInstance.post(props.options.url_rejectOrder, orderData.data).then(resp => {
      setLoading(false);
      const result = unwrapActionResult(resp);
      // -1 here means the order was already refunded: treat it as declined.
      if (isActionOk(result) || Number(result?.status) === -1) {
        // Done: close, confirm with a toast, and take the order off the list now.
        props.hideModal();
        eventEmitter.emit("showToast", {
          type: "info",
          title: translate(dictionary, "orders.rejectedToast", "Order #{id} rejected", { id: props.itemId }),
        });
        emitOrderClosed(props.itemId);
        return;
      }
      appAlert(dictionary["general.alerts"], actionErrorMessage(result, dictionary), [
        { text: dictionary["okay"], onPress: () => props.hideModal()},
      ], { kind: "error" });
    }).catch(error => {
      setLoading(false);
      appAlert(dictionary["general.alerts"], requestErrorMessage(error, dictionary), [
        { text: dictionary["okay"], onPress: () => props.hideModal()},
      ], { kind: "error" });
    });
  };

  useEffect(() => {
    setOrderData({
      data: {
        Orderid: props.itemId,
        ...(deliveronOn ? { deliveronOrderId: deliveronData.order_id_deliveron ?? null } : {}),
        PendingOrders: props.PendingOrders,
      },
    });
  }, [props.itemId, deliveronOn, deliveronData, props.PendingOrders]);

  return (
    <RejectOrderBody
      order={order}
      currency={props.currency}
      smsAvailable={!!order?.phone_number && order.phone_number !== NO_PHONE}
      courier={courierBooked ? (deliveronData.name || deliveronData.companyName || true) : null}
      loading={loading}
      onCancel={props.hideModal}
      onConfirm={rejectOrder}
      dictionary={dictionary}
    />
  );
}
