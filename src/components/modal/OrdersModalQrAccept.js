import React, { useState, useEffect, useContext } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import axiosInstance from "../../apiConfig/apiRequests";
import { LanguageContext } from "../Language";
import {
  unwrapActionResult,
  isActionOk,
  isZapioPriceChanged,
  actionErrorMessage,
  requestErrorMessage,
  zapioPriceChangedMessage,
} from "../../utils/orderActionResponse";
import { translate } from "../products/productsUi";
import { clockAfter } from "./PrepTimeSelector";
import { AcceptFooter, acceptBodyStyles as body } from "./AcceptSheet";
import { useNavigation } from "@react-navigation/native";
import eventEmitter from "../../utils/EventEmitter";
import { requestShowAccepted } from "../../utils/acceptedOrderRequests";
import { appAlert } from "../../utils/appAlert";

export default function OrdersModalContent(props) {
  const { width } = useWindowDimensions();
  const [acceptData, setAcceptData] = useState({});
  const [loading, setLoading] = useState(false);
  const { dictionary } = useContext(LanguageContext);
  const t = (key, fallback, vars) => translate(dictionary, key, fallback, vars);
  const navigation = useNavigation();
  const isWide = width >= 600;

  useEffect(() => {
    setAcceptData({
      data: {
        Orderid: props.itemId,
        orderDelyTime: props.forDelivery !== 0 ? props.forDelivery : null,
      },
    });
  }, [props.itemId, props.forDelivery]);

  const acceptOrder = async () => {
    setLoading(true);

    let result;
    try {
      const acceptResponse = await axiosInstance.post(props.options.url_acceptOrder, acceptData.data);
      result = unwrapActionResult(acceptResponse);
    } catch (error) {
      setLoading(false);
      appAlert(dictionary["general.alerts"], requestErrorMessage(error, dictionary), [
        { text: dictionary["okay"], onPress: () => props.hideModal() },
      ], { kind: "error" });
      return;
    }

    setLoading(false);

    // QR orders are not delivered, so Zapio should not report a courier price
    // change here; kept so the reply is never mistaken for success.
    if (isZapioPriceChanged(result)) {
      appAlert(
        dictionary["general.alerts"],
        zapioPriceChangedMessage(result, dictionary),
        [
          { text: dictionary["cancel"] || "Cancel", style: "cancel", onPress: () => props.hideModal() },
          { text: dictionary["orders.accept"] || "Accept", onPress: () => acceptOrder() },
        ],
        { cancelable: false }
      );
      return;
    }

    if (!isActionOk(result)) {
      appAlert(dictionary["general.alerts"], actionErrorMessage(result, dictionary), [
        { text: dictionary["okay"], onPress: () => props.hideModal() },
      ], { kind: "error" });
      return;
    }

    // Accepted: close, confirm with a toast, and open the order in Accepted.
    props.hideModal();
    eventEmitter.emit("showToast", {
      type: "success",
      title: t("orders.acceptedToast", "Order #{id} accepted", { id: props.itemId }),
      subtitle: dictionary["dv.orderSuccess"] || "",
    });
    requestShowAccepted({ orderId: props.itemId, kind: "qr" });
    navigation.navigate("QrOrders", { screen: "QrOrdersScreen", params: { screen: "AcceptedOrders" } });
  };

  const minutes = Number(props.forDelivery) || 0;
  const label = loading
    ? t("orders.accepting", "Accepting…")
    : minutes === 0
      ? (dictionary["orders.accept"] || "Accept")
      : t("orders.acceptReady", "Accept · ready {time}", { time: clockAfter(minutes) });

  return (
    <View style={body.wrapper}>
      <ScrollView
        style={body.body}
        contentContainerStyle={[body.bodyContent, isWide && body.bodyContentWide]}
        keyboardShouldPersistTaps="handled"
      >
        {props.children}
      </ScrollView>
      <AcceptFooter
        onCancel={props.hideModal}
        onAccept={acceptOrder}
        label={label}
        cancelLabel={dictionary["cancel"] || "Cancel"}
        loading={loading}
      />
    </View>
  );
}
