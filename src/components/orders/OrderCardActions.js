import React, { useContext, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "react-native-paper";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Card } from "react-native-paper";
import { LanguageContext } from "../Language";
import OrdersModalMoreActions from "../modal/OrdersModalMoreActions";
import { OrderActionLabelButton, OrderActionRow } from "./OrderActionButtons";

export default function OrderCardActions({
  onAccept,
  onReject,
  onEdit,
  onSchedule,
  onDelay,
  acceptLabel,
  rejectLabel,
  showEdit = false,
  showSchedule = false,
  showDelay = false,
  loading = false,
  rejectRestricted = false,
}) {
  const { dictionary } = useContext(LanguageContext);
  const [moreActionsVisible, setMoreActionsVisible] = useState(false);
  const hasMoreActions = showEdit || showSchedule || showDelay;

  return (
    <Card.Actions style={styles.actions}>
      <View style={styles.actionsWrap}>
        <OrderActionRow>
          {(sizes) => (
            <>
              <OrderActionLabelButton
                variant="accept"
                label={acceptLabel || dictionary["orders.accept"] || "Accept"}
                disabled={loading}
                sizes={sizes}
                onPress={() => {
                  if (loading) return;
                  setMoreActionsVisible(false);
                  onAccept?.();
                }}
              />

              {!rejectRestricted && (
              <OrderActionLabelButton
                variant="reject"
                label={rejectLabel || dictionary["orders.reject"] || "Reject"}
                disabled={loading}
                sizes={sizes}
                onPress={() => {
                  if (loading) return;
                  setMoreActionsVisible(false);
                  onReject?.();
                }}
              />
              )}

              {hasMoreActions ? (
                <OrderActionLabelButton
                  variant="more"
                  icon="dots-horizontal"
                  disabled={loading}
                  sizes={sizes}
                  onPress={() => {
                    if (loading) return;
                    setMoreActionsVisible((prev) => !prev);
                  }}
                />
              ) : null}
            </>
          )}
        </OrderActionRow>

        {rejectRestricted && (
          <View style={styles.restrictedNote}>
            <MaterialCommunityIcons name="lock-outline" size={14} color="#5f6368" />
            <Text style={styles.restrictedText}>
              {dictionary["orders.rejectOnlyInAdmin"] || "Orders can be rejected only from the admin panel."}
            </Text>
          </View>
        )}

        <OrdersModalMoreActions
          visible={moreActionsVisible && hasMoreActions}
          onClose={() => setMoreActionsVisible(false)}
          showEdit={showEdit}
          showSchedule={showSchedule}
          showDelay={showDelay}
          loading={loading}
          onEdit={onEdit}
          onSchedule={onSchedule}
          onDelay={onDelay}
        />
      </View>
    </Card.Actions>
  );
}

const styles = StyleSheet.create({
  restrictedNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8,
  },
  restrictedText: {
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 16,
    color: "#5f6368",
  },
  actions: {
    width: "100%",
    paddingHorizontal: 0,
    paddingLeft: 0,
    paddingRight: 0,
    marginTop: 4,
    alignItems: "stretch",
    justifyContent: "flex-start",
    flexWrap: "nowrap",
  },
  actionsWrap: {
    width: "100%",
    alignSelf: "stretch",
    flexGrow: 1,
  },
});
