import React, { useState, useEffect, useContext } from "react";
import { Text } from "react-native-paper";
import {
  StyleSheet,
  View,
  ScrollView,
  Pressable,
  ActivityIndicator,
  useWindowDimensions,
} from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import axiosInstance from "../../apiConfig/apiRequests";
import { LanguageContext } from "../Language";
import {
  unwrapActionResult,
  isActionOk,
  deliveronErrorMessage,
  isZapioPriceChanged,
  actionErrorMessage,
  requestErrorMessage,
  isZapioDeliveryOrder,
} from "../../utils/orderActionResponse";
import { productColors as C, translate } from "../products/productsUi";
import { clockAfter } from "./PrepTimeSelector";
import { AcceptFooter, acceptBodyStyles as body } from "./AcceptSheet";
import { useNavigation } from "@react-navigation/native";
import eventEmitter from "../../utils/EventEmitter";
import { requestShowAccepted } from "../../utils/acceptedOrderRequests";
import { appAlert } from "../../utils/appAlert";

const courierValue = (item) => item?.id || item?.companyId || item?.type || null;
const courierMatches = (item, selected) =>
  item.id == selected || item.companyId == selected || item.type == selected;

export default function OrdersModalContent(props) {
  const { width } = useWindowDimensions();
  const [orderData, setOrderData] = useState({});
  const [acceptData, setAcceptData] = useState({});
  const [deliveron, setDeliveron] = useState({ data: [], error: "" });
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const [quoteChecking, setQuoteChecking] = useState(false);
  // Zapio's changed courier price (from the check on open, or a -15 on accept).
  // While it is shown, Accept means "accept with the new price".
  const [priceNotice, setPriceNotice] = useState(null);
  const { dictionary } = useContext(LanguageContext);
  const t = (key, fallback, vars) => translate(dictionary, key, fallback, vars);
  const navigation = useNavigation();

  const isWide = width >= 600;
  const isTakeaway = props.takeAway === 1;
  const showCouriers = props.deliveron?.status !== -2 && !isTakeaway;

  useEffect(() => {
    if (props.takeAway === 1) {
      setDeliveron({ data: [], error: "" });
      return;
    }

    if (props.deliveron?.content &&
        ((Array.isArray(props.deliveron.content) && props.deliveron.content.length > 0) ||
         (typeof props.deliveron.content === 'object' && Object.keys(props.deliveron.content).length > 0))) {
      const content = Array.isArray(props.deliveron.content) ? props.deliveron.content : [props.deliveron.content];
      setDeliveron({ data: content, error: "" });
      if (content.length > 0) {
        setSelected(courierValue(content[0]));
      }
    } else if (props.deliveron?.status === undefined && props.takeAway !== 1 &&
      (!props.deliveron?.content ||
       (typeof props.deliveron.content === 'string') ||
       (Array.isArray(props.deliveron.content) && props.deliveron.content.length === 0) ||
       (typeof props.deliveron.content === 'object' && Object.keys(props.deliveron.content).length === 0) ||
       props.deliveron?.response?.data?.original?.error ||
       props.deliveron?.content === undefined ||
       props.deliveron?.content === null)) {
      appAlert(
        dictionary["general.alerts"],
        dictionary["dv.empty"],
        [{ text: dictionary["okay"], onPress: () => props.hideModal() }], { kind: "error" }
      );
      props.hideModal();
    }
  }, [props.deliveron]);

  useEffect(() => {
    if (props.takeAway !== 1 && selected && deliveron.data) {
      const contentArray = Array.isArray(deliveron.data) ? deliveron.data : [deliveron.data];
      contentArray.forEach((item) => {
        if (courierMatches(item, selected)) {
          setOrderData({
            ...orderData,
            data: {
              deliveronOrder: 1,
              orderId: props.itemId,
              offer_id: item.id ?? null,
              companyId: item.companyId,
              companyName: item.name ?? item.companyName,
              type: item.type,
              orderDelyTime: props.forDelivery !== 0 ? props.forDelivery : null,
            },
          });

          setAcceptData({
            ...acceptData,
            data: {
              Orderid: props.itemId,
              orderDelyTime: props.forDelivery !== 0 ? props.forDelivery : null,
            },
          });
        }
      });
    } else {
      setOrderData({
        ...orderData,
        data: {
          Orderid: props.itemId,
          orderDelyTime: props.forDelivery !== 0 ? props.forDelivery : null,
        },
      });
      setAcceptData({
        ...acceptData,
        data: {
          Orderid: props.itemId,
          orderDelyTime: props.forDelivery !== 0 ? props.forDelivery : null,
        },
      });
    }
  }, [selected, props.forDelivery, props.takeAway, deliveron.data]);

  // Zapio delivery: check the live courier price when the dialog opens, as the web
  // admin does, so a changed price is seen before accepting. Accept checks it again
  // on the server, so a failure here never blocks accepting.
  useEffect(() => {
    const quoteUrl = props.options?.url_getZapioFulfillmentQuote;
    if (!quoteUrl || !isZapioDeliveryOrder(props.order)) {
      return undefined;
    }

    let cancelled = false;
    setQuoteChecking(true);

    axiosInstance.post(quoteUrl, { Orderid: props.itemId })
      .then((resp) => {
        if (cancelled) return;
        const result = unwrapActionResult(resp);
        if (result?.price_changed) {
          setPriceNotice(result);
        }
      })
      .catch((error) => {
        if (cancelled) return;
        // An older backend has no quote endpoint: accept still checks the price.
        if (error?.statusCode === 404) return;
        appAlert(dictionary["general.alerts"], requestErrorMessage(error, dictionary), [
          { text: dictionary["okay"] },
        ], { kind: "error" });
      })
      .finally(() => {
        if (!cancelled) setQuoteChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [props.itemId]);

  const acceptOrder = async () => {
    if (showCouriers && deliveron?.data != null && selected === null) {
      setDeliveron({ ...deliveron, error: t("orders.chooseCourier", "Choose a courier") });
      return;
    }

    setLoading(true);

    try {
      // Step 1: Send `url_deliveronRecheck` request if deliveron is enabled and not takeaway
      if (showCouriers) {
        const recheckResponse = await axiosInstance.post(props.options.url_deliveronRecheck, orderData.data);

        // Check for error in the response
        if (recheckResponse.data.data?.original?.status === -2 && recheckResponse.data.data?.original?.error) {
          appAlert(dictionary["general.alerts"], deliveronErrorMessage(recheckResponse.data.data.original, dictionary), [
            { text: dictionary["okay"], onPress: () => props.hideModal() },
          ], { kind: "error" });
          setLoading(false);
          return;
        }
      }

      // Step 2: Send `url_acceptOrder` request
      await submitAccept();
    } catch (error) {
      setLoading(false);
      appAlert(dictionary["general.alerts"], requestErrorMessage(error, dictionary), [
        { text: dictionary["okay"], onPress: () => props.hideModal() },
      ], { kind: "error" });
    }
  };

  // Accept. Zapio's "delivery price changed" (-15) shows the new courier cost in
  // the dialog; the next tap accepts with it (the server has recorded it as seen).
  const submitAccept = async () => {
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

    if (isZapioPriceChanged(result)) {
      setPriceNotice(result);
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
    requestShowAccepted({ orderId: props.itemId, kind: "online" });
    navigation.navigate("Orders", { screen: "Order", params: { screen: "AcceptedOrders" } });
  };

  const minutes = Number(props.forDelivery) || 0;
  const time = clockAfter(minutes);
  const acceptLabel = loading
    ? t("orders.accepting", "Accepting…")
    : priceNotice
      ? t("orders.acceptNewPrice", "Accept with new price")
      : minutes === 0
        ? (dictionary["orders.accept"] || "Accept")
        : isTakeaway
          ? t("orders.acceptReady", "Accept · ready {time}", { time })
          : t("orders.acceptArrives", "Accept · arrives {time}", { time });

  const couriers = Array.isArray(deliveron?.data) ? deliveron.data : [];
  const acceptDisabled = loading || quoteChecking || (
    props.deliveron?.status === 1 && !isTakeaway && couriers.length === 0
  );

  const courierCost = priceNotice?.delivery_cost ?? priceNotice?.provider_cost ?? null;

  return (
    <View style={body.wrapper}>
      <ScrollView
        style={body.body}
        contentContainerStyle={[body.bodyContent, isWide && body.bodyContentWide]}
        keyboardShouldPersistTaps="handled"
      >
        {props.children}

        {showCouriers && couriers.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>{t("orders.courier", "Courier")}</Text>
            <View accessibilityRole="radiogroup" style={styles.courierList}>
              {couriers.map((item, index) => {
                const value = courierValue(item);
                const active = selected !== null && courierMatches(item, selected);
                const price = item.price ?? item.price_before_accept;
                return (
                  <Pressable
                    key={`${value ?? "courier"}-${index}`}
                    style={({ pressed }) => [styles.courier, active && styles.courierActive, pressed && styles.pressed]}
                    onPress={() => {
                      setSelected(value);
                      setDeliveron({ ...deliveron, error: "" });
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                  >
                    <View style={[styles.radio, active && styles.radioActive]}>
                      {active && <View style={styles.radioDot} />}
                    </View>
                    <Text style={styles.courierName} numberOfLines={1}>{item.name || item.companyName}</Text>
                    {price != null && <Text style={styles.courierPrice}>{price}</Text>}
                  </Pressable>
                );
              })}
            </View>
            {!!deliveron?.error && <Text style={styles.errorText}>{deliveron.error}</Text>}
          </View>
        )}

        {quoteChecking && (
          <View style={styles.checking}>
            <ActivityIndicator size="small" color={C.textMuted} />
            <Text style={styles.checkingText}>{t("orders.checkingCourierPrice", "Checking courier price…")}</Text>
          </View>
        )}

        {!!priceNotice && (
          <View style={styles.notice} accessibilityRole="alert">
            <MaterialCommunityIcons name="alert-outline" size={20} color={C.amberText} />
            <View style={styles.noticeBody}>
              <Text style={styles.noticeTitle}>{t("orders.zapioPriceChangedTitle", "Courier price changed")}</Text>
              {courierCost != null && (
                <Text style={styles.noticeText}>
                  {t("orders.courierCostLine", "Courier cost: {cost}", { cost: courierCost })}
                </Text>
              )}
              {priceNotice.delivery_price != null && (
                <Text style={styles.noticeText}>
                  {t("orders.customerPaysLine", "Customer pays {price} for delivery", { price: priceNotice.delivery_price })}
                </Text>
              )}
              {priceNotice.total_cost != null && (
                <Text style={styles.noticeText}>
                  {t("orders.totalLine", "Total: {total}", { total: priceNotice.total_cost })}
                </Text>
              )}
            </View>
          </View>
        )}
      </ScrollView>

      <AcceptFooter
        onCancel={props.hideModal}
        onAccept={acceptOrder}
        label={acceptLabel}
        cancelLabel={dictionary["cancel"] || "Cancel"}
        loading={loading}
        disabled={acceptDisabled}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: "500",
    color: C.textMuted,
  },
  courierList: {
    gap: 8,
  },
  courier: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: C.border,
    backgroundColor: "#fff",
  },
  courierActive: {
    borderWidth: 2,
    borderColor: C.linkBlue,
    backgroundColor: C.chipBg,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: C.grey,
    alignItems: "center",
    justifyContent: "center",
  },
  radioActive: {
    borderColor: C.linkBlue,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: C.linkBlue,
  },
  courierName: {
    flex: 1,
    fontSize: 15,
    color: C.text,
  },
  courierPrice: {
    fontSize: 15,
    fontWeight: "700",
    color: C.text,
  },
  errorText: {
    fontSize: 13,
    color: C.redText,
  },
  checking: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  checkingText: {
    fontSize: 13,
    color: C.textMuted,
  },
  notice: {
    flexDirection: "row",
    gap: 10,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#f2c66d",
    backgroundColor: C.amberBg,
  },
  noticeBody: {
    flex: 1,
    gap: 4,
  },
  noticeTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: C.amberText,
  },
  noticeText: {
    fontSize: 14,
    lineHeight: 19,
    color: C.amberText,
  },
  pressed: {
    opacity: 0.7,
  },
});
