import React, { useState, useEffect, useContext } from "react";
import { Text, Button } from "react-native-paper";
import SelectOption from "../generate/SelectOption";
import Loader from "../generate/loader";
import {
  StyleSheet,
  View,
  Keyboard,
  TouchableWithoutFeedback,
  Alert,
  useWindowDimensions,
} from "react-native";
import axiosInstance from "../../apiConfig/apiRequests";
import { String, LanguageContext } from "../Language";
import {
  unwrapActionResult,
  isActionOk,
  isZapioPriceChanged,
  actionErrorMessage,
  requestErrorMessage,
  zapioPriceChangedMessage,
  isZapioDeliveryOrder,
} from "../../utils/orderActionResponse";

export default function OrdersModalContent(props) {
  const { width, height } = useWindowDimensions();
  const [orderData, setOrderData] = useState({});
  const [acceptData, setAcceptData] = useState({});
  const [deliveron, setDeliveron] = useState({ data: [], error: "" });
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const [quoteChecking, setQuoteChecking] = useState(false);
  const { dictionary } = useContext(LanguageContext);

  // Calculate responsive dimensions
  const isSmallScreen = width < 400;
  const isMediumScreen = width >= 400 && width < 600;
  const isLargeScreen = width >= 600;
  const isLandscape = width > height;

  const contentPadding = isSmallScreen ? 15 : isMediumScreen ? 18 : 20;
  const buttonPadding = isSmallScreen ? 5 : isMediumScreen ? 6 : 7;
  const buttonMargin = isSmallScreen ? 8 : isMediumScreen ? 9 : 10;
  const titleFontSize = isSmallScreen ? 16 : isMediumScreen ? 17 : 18;
  const inputFontSize = isSmallScreen ? 13 : 14;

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
        setSelected(content[0]?.id || content[0]?.companyId || content[0]?.type || null);
      }
    } else if (props.deliveron?.status === undefined && props.takeAway !== 1 && 
      (!props.deliveron?.content || 
       (typeof props.deliveron.content === 'string') ||
       (Array.isArray(props.deliveron.content) && props.deliveron.content.length === 0) || 
       (typeof props.deliveron.content === 'object' && Object.keys(props.deliveron.content).length === 0) ||
       props.deliveron?.response?.data?.original?.error || 
       props.deliveron?.content === undefined || 
       props.deliveron?.content === null)) {
      Alert.alert(
        dictionary["general.alerts"],
        dictionary["dv.empty"],
        [{ text: dictionary["okay"], onPress: () => props.hideModal() }]
      );
      props.hideModal();
    }
  }, [props.deliveron]);

  useEffect(() => {
    if (props.takeAway !== 1 && selected && deliveron.data) {
      const contentArray = Array.isArray(deliveron.data) ? deliveron.data : [deliveron.data];
      contentArray.forEach((item) => {
        if (item.id == selected || item.companyId == selected || item.type == selected) {
          setOrderData({
            ...orderData,
            data: {
              deliveronOrder: 1,
              orderId: props.itemId,
              offer_id: item.id ?? null,
              companyId: item.companyId,
              companyName: item.name ?? item.companyName,
              type: item.type == "glovo" || item.type == "wolt" ? item.type : item.type,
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
          Alert.alert(
            dictionary["general.alerts"],
            zapioPriceChangedMessage(result, dictionary, { askToAccept: false }),
            [{ text: dictionary["okay"] }]
          );
        }
      })
      .catch((error) => {
        if (cancelled) return;
        // An older backend has no quote endpoint: accept still checks the price.
        if (error?.statusCode === 404) return;
        Alert.alert(dictionary["general.alerts"], requestErrorMessage(error, dictionary), [
          { text: dictionary["okay"] },
        ]);
      })
      .finally(() => {
        if (!cancelled) setQuoteChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [props.itemId]);

  const acceptOrder = async () => {
    if (props.takeAway !== 1 && props.deliveron?.status !== -2 && deliveron?.data != null && selected === null) {
      setDeliveron({ ...deliveron, error: "Delivery option must be chosen!" });
      return;
    }

    setLoading(true);

    try {
      // Step 1: Send `url_deliveronRecheck` request if deliveron is enabled and not takeaway
      if (props.deliveron?.status !== -2 && props.takeAway !== 1) {
        const recheckResponse = await axiosInstance.post(props.options.url_deliveronRecheck, orderData.data);

        // Check for error in the response
        if (recheckResponse.data.data?.original?.status === -2 && recheckResponse.data.data?.original?.error) {
          Alert.alert(dictionary["general.alerts"], recheckResponse.data.data.original.error, [
            { text: dictionary["okay"], onPress: () => props.hideModal() },
          ]);
          setLoading(false);
          return;
        }
      }

      // Step 2: Send `url_acceptOrder` request
      await submitAccept();
    } catch (error) {
      setLoading(false);
      Alert.alert(dictionary["general.alerts"], requestErrorMessage(error, dictionary), [
        { text: dictionary["okay"], onPress: () => props.hideModal() },
      ]);
    }
  };

  // Accept, handling Zapio's "delivery price changed" (-15) by asking the
  // merchant to confirm the new courier cost and accepting again.
  const submitAccept = async () => {
    setLoading(true);

    let result;
    try {
      const acceptResponse = await axiosInstance.post(props.options.url_acceptOrder, acceptData.data);
      result = unwrapActionResult(acceptResponse);
    } catch (error) {
      setLoading(false);
      Alert.alert(dictionary["general.alerts"], requestErrorMessage(error, dictionary), [
        { text: dictionary["okay"], onPress: () => props.hideModal() },
      ]);
      return;
    }

    setLoading(false);

    if (isZapioPriceChanged(result)) {
      Alert.alert(
        dictionary["general.alerts"],
        zapioPriceChangedMessage(result, dictionary),
        [
          { text: dictionary["cancel"] || "Cancel", style: "cancel", onPress: () => props.hideModal() },
          { text: dictionary["orders.accept"] || "Accept", onPress: () => submitAccept() },
        ],
        { cancelable: false }
      );
      return;
    }

    if (!isActionOk(result)) {
      Alert.alert(dictionary["general.alerts"], actionErrorMessage(result, dictionary), [
        { text: dictionary["okay"], onPress: () => props.hideModal() },
      ]);
      return;
    }

    Alert.alert(dictionary["general.alerts"], dictionary['dv.orderSuccess'], [
      { text: dictionary["okay"], onPress: () => props.hideModal() },
    ]);
  };

  return (
    <>
      <TouchableWithoutFeedback onPress={() => Keyboard.dismiss()}>
        <View style={[styles.content, { padding: contentPadding }]}>
          {(loading || quoteChecking) && <Loader />}

          {props.deliveron?.status !== -2 && props.takeAway !== 1 ? (
            <SelectOption
              value={selected}
              onValueChange={(value) => {
                setSelected(value);
                setDeliveron({ ...deliveron, error: "" });
              }}
              items={deliveron?.data || []}
              key={(item) => item?.id || item?.companyId || item?.type || ""}
              error={!!deliveron?.error}
              errorText={deliveron?.error || ""}
            />
          ) : null}

          <View style={styles.buttonModal}>
            <Button
              mode="contained"
              textColor="white"
              style={styles.buttonAccept}
              contentStyle={styles.buttonAcceptContent}
              labelStyle={styles.buttonAcceptLabel}
              onPress={acceptOrder}
              disabled={loading || quoteChecking || (
                props.deliveron?.status === 1 && 
                props.takeAway !== 1 && 
                deliveron?.data?.length === 0
              )}
            >
              {loading ? "მიღება..." : (dictionary["orders.approve"] || "დადასტურება")}
            </Button>
          </View>
        </View>
      </TouchableWithoutFeedback>
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    width: "100%",
  },
  contentTitle: {
    width: "100%",
    marginTop: 20,
    marginBottom: 20,
    fontWeight: "500",
  },
  contentInput: {
    width: "100%",
    marginBottom: 25,
    paddingLeft: 1,
  },
  buttonModal: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    paddingTop: 48,
    width: "100%",
  },
  buttonAccept: {
    backgroundColor: "#28A745",
    borderRadius: 10,
    minWidth: 220,
  },
  buttonAcceptContent: {
    minHeight: 56,
    paddingHorizontal: 48,
    justifyContent: "center",
  },
  buttonAcceptLabel: {
    fontSize: 18,
    fontWeight: "700",
  },
});
