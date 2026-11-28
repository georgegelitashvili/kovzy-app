import React, { useState, useCallback, useMemo, useContext, useEffect } from "react";
import { StyleSheet, View, Modal, Text, useWindowDimensions } from "react-native";
import OrdersModalAccept from "./OrdersModalAccept";
import OrdersModalReject from "./OrdersModalReject";
import OrdersModalStatus from "./OrdersModalStatus";
import PrepTimeSelector from "./PrepTimeSelector";
import { LanguageContext } from "../Language";
import { normalizePrepTime } from "../../utils/orderActionResponse";
import { translate } from "../products/productsUi";
import AcceptSheet from "./AcceptSheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const generateItems = (deliveron) => {
  if (Array.isArray(deliveron) && deliveron.length > 0) {
    return deliveron.map((item) => ({
      label: `${item.name || item.companyName} - ${item.price ?? item.price_before_accept}`,
      value: item.id ?? item.companyId ?? item.type,
    }));
  }

  if (deliveron?.data?.original?.content) {
    const content = deliveron.data.original.content;
    if (Array.isArray(content)) {
      return content.map((item) => ({
        label: `${item.name || item.companyName} - ${item.price ?? item.price_before_accept}`,
        value: item.id ?? item.companyId ?? item.type,
      }));
    }
    return [{
      label: `${content.name || content.companyName} - ${content.price ?? content.price_before_accept}`,
      value: content.id ?? content.companyId ?? content.type,
    }];
  }

  if (deliveron?.original?.content) {
    const content = deliveron.original.content;
    if (Array.isArray(content)) {
      return content.map((item) => ({
        label: `${item.name || item.companyName} - ${item.price ?? item.price_before_accept}`,
        value: item.id ?? item.companyId ?? item.type,
      }));
    }
    return [{
      label: `${content.name || content.companyName} - ${content.price ?? content.price_before_accept}`,
      value: content.id ?? content.companyId ?? content.type,
    }];
  }

  return [];
};

export default function OrdersModal({
  isVisible,
  onChangeState,
  orders,
  hasItemId,
  deliveron,
  deliveronOptions,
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
  // Start from the merchant's default preparation time, as the web admin does, so
  // the time shown in the picker is the time sent. 0 = not configured: nothing is sent.
  const initialPrepTime = normalizePrepTime(defaultPrepTime);
  const [forDelivery, setForDelivery] = useState(initialPrepTime);

  // Calculate responsive dimensions
  const isSmallScreen = width < 400;
  const isMediumScreen = width >= 400 && width < 600;
  const isLandscape = width > height;

  const modalWidth = isSmallScreen ? "90%" : isMediumScreen ? "85%" : "80%";
  const modalMaxHeight = isLandscape ? "90%" : "80%";
  const modalPadding = isSmallScreen ? 8 : isMediumScreen ? 12 : 15;

  const items = useMemo(() => generateItems(deliveron), [deliveron]);

  const hideModal = useCallback(() => onChangeState(false), [onChangeState]);

  // Reset forDelivery when the modal is visible
  useEffect(() => {
    if (isVisible) {
      setForDelivery(initialPrepTime);
    }
  }, [isVisible, initialPrepTime]);

  const acceptOrder = useMemo(
    () => orders?.find((item) => item.id == hasItemId) ?? null,
    [orders, hasItemId]
  );

  const modalContent = useMemo(() => {
    const commonProps = {
      itemId: hasItemId,
      deliveron: deliveron.original ?? deliveron,
      options,
      takeAway,
      hideModal,
    };

    switch (type) {
      case "accept":
        return (
          <OrdersModalAccept
            {...commonProps}
            order={acceptOrder}
            items={items}
            deliveronOptions={deliveronOptions}
            forDelivery={forDelivery}
          >
            <PrepTimeSelector
              value={forDelivery}
              onChange={setForDelivery}
              defaultMinutes={initialPrepTime}
              takeAway={takeAway}
              dictionary={dictionary}
            />
          </OrdersModalAccept>
        );
      case "reject":
        return <OrdersModalReject {...commonProps} orders={orders} PendingOrders={PendingOrders} currency={currency} />;
      case "status":
        return <OrdersModalStatus {...commonProps} orders={orders} deliveronOptions={deliveronOptions} />;
      default:
        return (
          <View>
            <Text>Error: Invalid Modal Type</Text>
          </View>
        ); // Fallback for unknown type
    }
  }, [type, hasItemId, deliveron, options, takeAway, items, deliveronOptions, orders, forDelivery, acceptOrder, initialPrepTime, dictionary, hideModal, currency, PendingOrders]);

  // Check if we should hide the modal (after all hooks are called)
  const shouldHide = type !== "reject" && type !== "status" && type !== "accept";

  // Return null only after all hooks have been called
  if (shouldHide) {
    return null;
  }

  if (type === "accept" || type === "reject" || type === "status") {
    const t = (key, fallback, vars) => translate(dictionary, key, fallback, vars);
    // Screens that open reject from the accepted list don't pass takeAway; the order knows.
    const isTakeaway = Number(takeAway ?? acceptOrder?.take_away) === 1;
    const chips = [
      {
        icon: isTakeaway ? "shopping-outline" : "moped-outline",
        text: isTakeaway ? (dictionary["orders.takeAway"] || "Takeaway") : t("orders.delivery", "Delivery"),
        tone: "blue",
      },
    ];
    if (type === "reject" && Number(acceptOrder?.status) >= 1) {
      chips.push({ icon: "check-circle-outline", text: t("orders.alreadyAccepted", "Already accepted"), tone: "amber" });
    }
    if (acceptOrder?.total_cost != null) {
      chips.push({ text: `${t("orders.totalShort", "Total")} ${acceptOrder.total_cost}${currency ? ` ${currency}` : ""}` });
    }
    if (acceptOrder?.payment_type) {
      chips.push({ text: String(acceptOrder.payment_type) });
    }

    return (
      <AcceptSheet
        visible={isVisible}
        onClose={hideModal}
        title={type === "reject"
          ? t("orders.rejectOrderTitle", "Reject order #{id}", { id: acceptOrder?.id ?? hasItemId })
          : type === "status"
            ? t("orders.finishOrderTitle", "Finish order #{id}", { id: acceptOrder?.id ?? hasItemId })
            : t("orders.acceptOrderTitle", "Accept order #{id}", { id: acceptOrder?.id ?? hasItemId })}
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
