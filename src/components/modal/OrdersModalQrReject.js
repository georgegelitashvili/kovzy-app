import React, { useState, useEffect, useContext, useMemo } from 'react';
import axiosInstance from "../../apiConfig/apiRequests";
import { LanguageContext } from '../Language';
import { unwrapActionResult, isActionOk, actionErrorMessage, requestErrorMessage } from "../../utils/orderActionResponse";
import RejectOrderBody from "./RejectOrderBody";
import { appAlert } from "../../utils/appAlert";
import { emitOrderClosed } from "../../utils/orderEvents";
import eventEmitter from "../../utils/EventEmitter";
import { translate } from "../products/productsUi";

// The backend stores this when a QR customer skipped the phone field; no SMS goes out then.
const NO_PHONE = "not provided";

export default function OrdersModalContent(props) {
  const [orderData, setOrderData] = useState({});
  const [loading, setLoading] = useState(false);
  const { dictionary } = useContext(LanguageContext);

  const order = useMemo(
    () => props.orders?.find((item) => item.id == props.itemId) ?? null,
    [props.orders, props.itemId]
  );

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
        { text: dictionary["okay"], onPress: () => props.hideModal() },
      ], { kind: "error" });
    }).catch(error => {
      setLoading(false);
      appAlert(dictionary["general.alerts"], requestErrorMessage(error, dictionary), [
        { text: dictionary["okay"], onPress: () => props.hideModal() },
      ], { kind: "error" });
    });
  };

  useEffect(() => {
    setOrderData({
      data: {
        Orderid: props.itemId,
        PendingOrders: props.PendingOrders,
      },
    });
  }, [props.itemId, props.PendingOrders]);

  return (
    <RejectOrderBody
      order={order}
      currency={props.currency}
      smsAvailable={!!order?.phone_number && order.phone_number !== NO_PHONE}
      loading={loading}
      onCancel={props.hideModal}
      onConfirm={rejectOrder}
      dictionary={dictionary}
    />
  );
}
