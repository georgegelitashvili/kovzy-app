import React from "react";
import { StyleSheet, View, ScrollView, ActivityIndicator, useWindowDimensions } from "react-native";
import { Text, Button } from "react-native-paper";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { productColors as C, translate } from "../products/productsUi";
import { AcceptFooter, ACCEPT_GREEN, acceptBodyStyles as body } from "./AcceptSheet";

/**
 * Body + footer of the "finish order" dialog (order prepared).
 *
 * courier: null when no Deliveron courier is booked, else
 *   { state: "checking" | "ready" | "waiting" | "error", text }
 * Finishing waits for the courier status to allow it, as before; a failed
 * check can be retried instead of leaving the button disabled for good.
 */
export default function FinishOrderBody({
  courier = null,
  onRecheckCourier,
  zapioDelivery = false,
  loading = false,
  onCancel,
  onConfirm,
  dictionary,
}) {
  const { width } = useWindowDimensions();
  const isWide = width >= 600;
  const t = (key, fallback, vars) => translate(dictionary, key, fallback, vars);

  const courierTone = !courier
    ? null
    : courier.state === "ready"
      ? { bg: C.greenBg, border: C.greenBorder, fg: C.greenText, icon: "check-circle-outline" }
      : courier.state === "error"
        ? { bg: C.redBg, border: C.redBorder, fg: C.redText, icon: "alert-circle-outline" }
        : { bg: C.amberBg, border: C.amberBorder, fg: C.amberText, icon: "clock-outline" };

  const blocked = !!courier && courier.state !== "ready";

  return (
    <View style={body.wrapper}>
      <ScrollView style={body.body} contentContainerStyle={[body.bodyContent, isWide && body.bodyContentWide]}>
        <View style={styles.lead}>
          <View style={styles.leadIcon}>
            <MaterialCommunityIcons name="check-all" size={28} color={ACCEPT_GREEN} />
          </View>
          <View style={styles.leadText}>
            <Text style={styles.leadTitle}>{t("orders.finishQuestion", "Is the order ready?")}</Text>
            <Text style={styles.leadSub}>
              {t("orders.finishSub", "It is marked as prepared and leaves the accepted orders.")}
            </Text>
          </View>
        </View>

        {!!courier && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>{t("orders.courierStatus", "Courier status")}</Text>
            <View
              style={[styles.courierCard, { backgroundColor: courierTone.bg, borderColor: courierTone.border }]}
              accessibilityLiveRegion="polite"
            >
              {courier.state === "checking" ? (
                <ActivityIndicator size="small" color={courierTone.fg} />
              ) : (
                <MaterialCommunityIcons name={courierTone.icon} size={20} color={courierTone.fg} />
              )}
              <View style={styles.courierText}>
                <Text style={[styles.courierTitle, { color: courierTone.fg }]}>
                  {courier.state === "checking"
                    ? t("orders.courierChecking", "Checking the courier…")
                    : courier.state === "error"
                      ? t("orders.courierCheckFailed", "Couldn’t check the courier")
                      : courier.text || (courier.state === "ready"
                          ? t("orders.courierReady", "The courier status allows finishing")
                          : t("orders.courierWaiting", "Waiting for the courier"))}
                </Text>
                {courier.state === "waiting" && (
                  <Text style={[styles.courierSub, { color: courierTone.fg }]}>
                    {t("orders.courierWaitingSub", "You can finish the order once the courier status allows it.")}
                  </Text>
                )}
              </View>
            </View>
            {(courier.state === "waiting" || courier.state === "error") && !!onRecheckCourier && (
              <Button
                mode="text"
                icon="refresh"
                textColor={C.linkBlue}
                style={styles.recheck}
                onPress={onRecheckCourier}
              >
                {t("orders.checkAgain", "Check again")}
              </Button>
            )}
          </View>
        )}

        {zapioDelivery && (
          <View style={styles.note}>
            <MaterialCommunityIcons name="moped-outline" size={18} color={C.textMuted} />
            <Text style={styles.noteText}>
              {t("orders.zapioReadyNote", "Zapio is told the order is ready for the courier.")}
            </Text>
          </View>
        )}
      </ScrollView>

      <AcceptFooter
        onCancel={onCancel}
        onAccept={onConfirm}
        label={loading
          ? t("orders.finishing", "Finishing…")
          : t("orders.markReady", "Mark as ready")}
        cancelLabel={t("orders.notYet", "Not yet")}
        loading={loading}
        disabled={blocked}
        confirmIcon="check-all"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  lead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  leadIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: C.greenBg,
    alignItems: "center",
    justifyContent: "center",
  },
  leadText: {
    flex: 1,
    gap: 2,
  },
  leadTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: C.text,
  },
  leadSub: {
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
  courierCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  courierText: {
    flex: 1,
    gap: 4,
  },
  courierTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
  },
  courierSub: {
    fontSize: 13,
    lineHeight: 18,
  },
  recheck: {
    alignSelf: "flex-start",
    marginLeft: -8,
  },
  note: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  noteText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: C.textMuted,
  },
});
