import React from "react";
import { StyleSheet, View, ScrollView, useWindowDimensions } from "react-native";
import { Text } from "react-native-paper";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { productColors as C, translate } from "../products/productsUi";
import { AcceptFooter, REJECT_RED, acceptBodyStyles as body } from "./AcceptSheet";

const TONES = {
  green: { bg: C.greenBg, fg: C.greenText },
  blue: { bg: C.chipBg, fg: C.linkBlue },
  amber: { bg: C.amberBg, fg: C.amberText },
  grey: { bg: C.dividerSoft, fg: C.textMuted },
};

/**
 * Body + footer of the reject dialog. It lists what the backend's reject does
 * for this order, so nothing comes as a surprise:
 *  - a paid online order (transaction_id) is refunded or its hold released;
 *  - the customer gets an SMS, unless they left no phone number;
 *  - a booked Deliveron courier is cancelled (courierName, or true when unnamed).
 */
export default function RejectOrderBody({
  order,
  currency,
  smsAvailable = true,
  courier = null,
  loading = false,
  onCancel,
  onConfirm,
  dictionary,
}) {
  const { width } = useWindowDimensions();
  const isWide = width >= 600;
  const t = (key, fallback, vars) => translate(dictionary, key, fallback, vars);
  const paid = !!order?.transaction_id;
  const amount = order?.total_cost != null
    ? `${order.total_cost}${currency ? ` ${currency}` : ""}`
    : null;

  const effects = [
    paid
      ? {
          icon: "credit-card-refund-outline",
          tone: "green",
          title: amount
            ? t("orders.refundTitle", "{amount} goes back to the customer", { amount })
            : t("orders.refundTitleNoAmount", "The payment goes back to the customer"),
          sub: t("orders.refundSub", "Refunded to the card or account they paid with."),
        }
      : {
          icon: "cash",
          tone: "grey",
          title: t("orders.noRefundTitle", "Nothing to refund"),
          sub: t("orders.noRefundSub", "The order was not paid online."),
        },
    smsAvailable
      ? {
          icon: "message-text-outline",
          tone: "blue",
          title: t("orders.rejectSmsTitle", "The customer gets an SMS"),
          sub: paid
            ? t("orders.rejectSmsSubPaid", "Saying the order was rejected and refunded.")
            : t("orders.rejectSmsSub", "Saying the order was rejected."),
        }
      : {
          icon: "message-off-outline",
          tone: "grey",
          title: t("orders.noSmsTitle", "No SMS is sent"),
          sub: t("orders.noSmsSub", "The customer left no phone number."),
        },
  ];
  if (courier) {
    effects.push({
      icon: "moped-outline",
      tone: "amber",
      title: t("orders.courierCancelTitle", "The booked courier is cancelled"),
      sub: typeof courier === "string"
        ? t("orders.courierCancelSubNamed", "{name} is told not to pick up the order.", { name: courier })
        : t("orders.courierCancelSub", "The courier is told not to pick up the order."),
    });
  }

  return (
    <View style={body.wrapper}>
      <ScrollView style={body.body} contentContainerStyle={[body.bodyContent, isWide && body.bodyContentWide]}>
        <View style={styles.warning}>
          <View style={styles.warningIcon}>
            <MaterialCommunityIcons name="close-circle-outline" size={28} color={REJECT_RED} />
          </View>
          <View style={styles.warningText}>
            <Text style={styles.warningTitle}>{t("orders.cantUndo", "This can’t be undone")}</Text>
            <Text style={styles.warningSub}>
              {t("orders.cantUndoSub", "The order is cancelled and moves to the order log.")}
            </Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{t("orders.whatHappens", "What happens next")}</Text>
          <View style={styles.effectList}>
            {effects.map((effect, index) => {
              const tone = TONES[effect.tone];
              return (
                <View key={effect.icon} style={[styles.effect, index > 0 && styles.effectDivider]}>
                  <View style={[styles.effectIcon, { backgroundColor: tone.bg }]}>
                    <MaterialCommunityIcons name={effect.icon} size={18} color={tone.fg} />
                  </View>
                  <View style={styles.effectText}>
                    <Text style={styles.effectTitle}>{effect.title}</Text>
                    <Text style={styles.effectSub}>{effect.sub}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      </ScrollView>

      <AcceptFooter
        onCancel={onCancel}
        onAccept={onConfirm}
        label={loading ? t("orders.rejecting", "Rejecting…") : t("orders.rejectOrder", "Reject order")}
        cancelLabel={t("orders.keepOrder", "Keep order")}
        loading={loading}
        confirmColor={REJECT_RED}
        confirmIcon="close"
        equalWidth
      />
    </View>
  );
}

const styles = StyleSheet.create({
  warning: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  warningIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: C.redBg,
    alignItems: "center",
    justifyContent: "center",
  },
  warningText: {
    flex: 1,
    gap: 2,
  },
  warningTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: C.text,
  },
  warningSub: {
    fontSize: 14,
    lineHeight: 19,
    color: C.textMuted,
  },
  section: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: "500",
    color: C.textMuted,
  },
  effectList: {
    borderWidth: 1,
    borderColor: C.divider,
    borderRadius: 12,
    overflow: "hidden",
  },
  effect: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  effectDivider: {
    borderTopWidth: 1,
    borderTopColor: C.dividerSoft,
  },
  effectIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  effectText: {
    flex: 1,
    gap: 2,
    paddingTop: 1,
  },
  effectTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "500",
    color: C.text,
  },
  effectSub: {
    fontSize: 13,
    lineHeight: 18,
    color: C.textMuted,
  },
});
