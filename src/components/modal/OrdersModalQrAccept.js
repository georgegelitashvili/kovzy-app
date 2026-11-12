import React, { useState, useEffect, useContext } from "react";
import { Text, Button } from "react-native-paper";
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
} from "../../utils/orderActionResponse";

export default function OrdersModalContent(props) {
  const { width, height } = useWindowDimensions();
  const [orderData, setOrderData] = useState({});
  const [acceptData, setAcceptData] = useState({});
  const [selected, setSelected] = useState(props.items ? props.items[0]?.value : null);
  const [loading, setLoading] = useState(false);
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

  // console.log(props.forDelivery);
  const acceptOrder = async () => {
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
          { text: dictionary["orders.accept"] || "Accept", onPress: () => acceptOrder() },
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

  useEffect(() => {
    if (props.items) {
      setSelected(props.items[0]?.value || null);
    }
  }, [props.items]);


  useEffect(() => {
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
  }, [selected, props.forDelivery, props.takeAway]);

  return (
    <>
      <TouchableWithoutFeedback onPress={() => Keyboard.dismiss()}>
        <View style={[styles.content, { padding: contentPadding }]}>
          {loading ? <Loader /> : null}

          <View style={styles.buttonModal}>
            <Button
              mode="contained"
              textColor="white"
              style={styles.buttonAccept}
              contentStyle={styles.buttonAcceptContent}
              labelStyle={styles.buttonAcceptLabel}
              onPress={acceptOrder}
            >
              {dictionary["orders.approve"] || "დადასტურება"}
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
