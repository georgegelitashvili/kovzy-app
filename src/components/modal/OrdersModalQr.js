import React, { useState, useCallback, useMemo, useContext, useEffect } from "react";
import { StyleSheet, View, Modal, Text, useWindowDimensions } from "react-native";
import OrdersModalAccept from "./OrdersModalQrAccept";
import OrdersModalReject from "./OrdersModalQrReject";
import OrdersModalStatus from "./OrdersModalQrStatus";
import PrepTimeSelector from "./PrepTimeSelector";
import AcceptSheet from "./AcceptSheet";
import { LanguageContext } from "../Language";
import { normalizePrepTime } from "../../utils/orderActionResponse";
import { translate } from "../products/productsUi";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// The backend stores this when a QR customer skipped the phone field; no SMS goes out then.
const NO_PHONE = "not provided";

export default function OrdersModal({
  isVisible,
  onChangeState,
  orders,
  hasItemId,
  type,
  options,
  takeAway,
  PendingOrders,
  defaultPrepTime,
  currency,
}) {
  // ALWAYS call ALL hooks at the top level - NEVER conditionally
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { dictionary } = useContext(LanguageContext);
  // Start from the merchant's default preparation time, as the web admin's QR page
  // does, so the time shown is the time sent. 0 = not configured: nothing is sent.
  const initialPrepTime = normalizePrepTime(defaultPrepTime);
  const [forDelivery, setForDelivery] = useState(initialPrepTime);

  // Calculate responsive dimensions
  const isSmallScreen = width < 400;
  const isMediumScreen = width >= 400 && width < 600;
  const isLandscape = width > height;

  const modalWidth = isSmallScreen ? "90%" : isMediumScreen ? "85%" : "80%";
  const modalMaxHeight = isLandscape ? "90%" : "80%";
  const modalPadding = isSmallScreen ? 8 : isMediumScreen ? 12 : 15;

  const hideModal = useCallback(() => onChangeState(false), [onChangeState]);

  useEffect(() => {
    if (isVisible) {
      setForDelivery(initialPrepTime);
    }
  }, [isVisible, initialPrepTime]);

  const order = useMemo(
    () => orders?.find((item) => item.id == hasItemId) ?? null,
    [orders, hasItemId]
  );
  const smsAvailable = !!order?.phone_number && order.phone_number !== NO_PHONE;

  const modalContent = useMemo(() => {
    const commonProps = {
      itemId: hasItemId,
      options,
      takeAway,
      hideModal,
    };

    switch (type) {
      case "accept":
        return (
          <OrdersModalAccept {...commonProps} forDelivery={forDelivery}>
            <PrepTimeSelector
              value={forDelivery}
              onChange={setForDelivery}
              defaultMinutes={initialPrepTime}
              mode="table"
              smsAvailable={smsAvailable}
              dictionary={dictionary}
            />
          </OrdersModalAccept>
        );
      case "reject":
        return <OrdersModalReject {...commonProps} orders={orders} PendingOrders={PendingOrders} currency={currency} />;
      case "status":
        return <OrdersModalStatus {...commonProps} orders={orders} />;
      default:
        return (
          <View>
            <Text>Error: Invalid Modal Type</Text>
          </View>
        );
    }
  }, [type, hasItemId, options, takeAway, orders, forDelivery, initialPrepTime, smsAvailable, dictionary, hideModal, PendingOrders, currency]);

  // Check if we should hide the modal (after all hooks are called)
  const shouldHide = type !== "reject" && type !== "status" && type !== "accept";

  // Return null only after all hooks have been called
  if (shouldHide) {
    return null;
  }

  if (type === "accept" || type === "reject" || type === "status") {
    const t = (key, fallback, vars) => translate(dictionary, key, fallback, vars);
    const chips = [];
    if (order?.table_number != null && order.table_number !== "") {
      chips.push({
        icon: "table-chair",
        text: `${dictionary["orders.table"] || "Table"} ${order.table_number}`,
        tone: "blue",
      });
    }
    if (type === "reject" && Number(order?.status) >= 1) {
      chips.push({ icon: "check-circle-outline", text: t("orders.alreadyAccepted", "Already accepted"), tone: "amber" });
    }
    if (order?.total_cost != null) {
      chips.push({ text: `${t("orders.totalShort", "Total")} ${order.total_cost}${currency ? ` ${currency}` : ""}` });
    }
    if (order?.payment_type) {
      chips.push({ text: String(order.payment_type) });
    }

    return (
      <AcceptSheet
        visible={isVisible}
        onClose={hideModal}
        title={type === "reject"
          ? t("orders.rejectOrderTitle", "Reject order #{id}", { id: order?.id ?? hasItemId })
          : type === "status"
            ? t("orders.finishOrderTitle", "Finish order #{id}", { id: order?.id ?? hasItemId })
            : t("orders.acceptOrderTitle", "Accept order #{id}", { id: order?.id ?? hasItemId })}
        chips={chips}
        closeLabel={dictionary["close"] || "Close"}
      >
        {modalContent}
      </AcceptSheet>
    );
  }

  return (
    <Modal
      visible={isVisible}
      animationType="fade"
      transparent={true}
      onRequestClose={hideModal}
    >
      <View style={[styles.modal, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={[
          styles.modalContent,
          {
            width: modalWidth,
            maxHeight: modalMaxHeight,
            padding: modalPadding
          }
        ]}>
          {modalContent}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modal: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.6)",
  },
  modalContent: {
    backgroundColor: "white",
    borderRadius: 10,
    elevation: 5,
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    position: "relative",
  },
});
