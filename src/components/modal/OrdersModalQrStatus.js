import React, { useState, useContext } from 'react';
import axiosInstance from "../../apiConfig/apiRequests";
import { LanguageContext } from '../Language';
import { unwrapActionResult, isActionOk, actionErrorMessage, requestErrorMessage } from "../../utils/orderActionResponse";
import FinishOrderBody from "./FinishOrderBody";
import { appAlert } from "../../utils/appAlert";
import { emitOrderClosed } from "../../utils/orderEvents";
import eventEmitter from "../../utils/EventEmitter";
import { translate } from "../products/productsUi";

// QR orders have no courier, so finishing never waits on a courier check.
export default function OrdersModalContent(props) {
  const [loading, setLoading] = useState(false);
  const { dictionary } = useContext(LanguageContext);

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
      loading={loading}
      onCancel={props.hideModal}
      onConfirm={finishOrder}
      dictionary={dictionary}
    />
  );
}
