import React, { useContext, useEffect, useState } from "react";
import { Modal, StyleSheet, View, Pressable, useWindowDimensions } from "react-native";
import { Text, Button } from "react-native-paper";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { LanguageContext } from "../Language";
import { productColors as C, translate } from "../products/productsUi";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// `value` is the API's disabled_by: "" = all channels.
const CHANNELS = [
  { value: "", labelKey: "prod.allChannels", fallback: "All channels" },
  { value: "qr-menu", labelKey: "prod.chipQr", fallback: "QR menu" },
  { value: "online", labelKey: "prod.chipOnline", fallback: "Online" },
];

const MAX_NAMES = 3;

/**
 * Bulk availability for the selected products: pick where, then Turn on or
 * Turn off. Explicit on/off (not a toggle) so a mixed selection ends up in
 * the state the merchant chose.
 */
export default function ProductsBulkActivityModal({
  visible,
  selectedCount = 0,
  selectedNames = [],
  onClose,
  onApply,
  loading = false,
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { dictionary } = useContext(LanguageContext);
  const t = (key, fallback, vars) => translate(dictionary, key, fallback, vars);
  const isWide = width >= 600;
  const [channel, setChannel] = useState("");
  const [action, setAction] = useState(null);

  // Each opening starts from "everywhere".
  useEffect(() => {
    if (visible) {
      setChannel("");
      setAction(null);
    }
  }, [visible]);

  const apply = (nextAction) => {
    setAction(nextAction);
    onApply([channel], nextAction);
  };

  const shownNames = selectedNames.slice(0, MAX_NAMES).join(", ");
  const moreCount = selectedNames.length - MAX_NAMES;
  const names = moreCount > 0 ? `${shownNames} +${moreCount}` : shownNames;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[styles.overlay, isWide && styles.overlayWide, { paddingTop: insets.top + 8 }, isWide && { paddingBottom: insets.bottom + 24 }]}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={dictionary["cancel"] || "Cancel"}
      >
        <Pressable
          style={[styles.sheet, isWide && styles.sheetWide, !isWide && { paddingBottom: 28 + insets.bottom }]}
          onPress={() => {}}
          accessibilityViewIsModal
        >
          {!isWide && <View style={styles.handle} />}

          <View style={styles.titleRow}>
            <Text style={styles.title} accessibilityRole="header">
              {t("prod.changeAvailability", "Change availability")}
            </Text>
            <Pressable
              style={styles.closeButton}
              onPress={onClose}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel={dictionary["cancel"] || "Cancel"}
            >
              <MaterialCommunityIcons name="close" size={22} color={C.textMuted} />
            </Pressable>
          </View>
          <Text style={styles.subtitle}>
            {names
              ? t("prod.forProducts", "For {count} products: {names}", { count: selectedCount, names })
              : t("prod.selectedCount", "{count} products selected", { count: selectedCount })}
          </Text>

          <Text style={styles.sectionLabel}>{t("prod.where", "Where")}</Text>
          <View style={styles.segment} accessibilityRole="radiogroup">
            {CHANNELS.map((item) => {
              const active = channel === item.value;
              return (
                <Pressable
                  key={item.value || "all"}
                  onPress={() => setChannel(item.value)}
                  disabled={loading}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active, disabled: loading }}
                  style={[styles.segmentItem, active && styles.segmentItemActive]}
                >
                  <Text style={[styles.segmentLabel, active && styles.segmentLabelActive]} numberOfLines={1}>
                    {t(item.labelKey, item.fallback)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.actions}>
            <Button
              mode="outlined"
              disabled={loading}
              loading={loading && action === "disable"}
              textColor={C.redText}
              buttonColor={C.redBg}
              style={[styles.actionButton, styles.offButton]}
              contentStyle={styles.actionContent}
              labelStyle={styles.actionLabel}
              icon={({ color }) => <MaterialCommunityIcons name="power" size={20} color={color} />}
              onPress={() => apply("disable")}
            >
              {t("prod.turnOff", "Turn off")}
            </Button>
            <Button
              mode="contained"
              disabled={loading}
              loading={loading && action === "enable"}
              buttonColor={C.greenText}
              style={styles.actionButton}
              contentStyle={styles.actionContent}
              labelStyle={styles.actionLabel}
              icon={({ color }) => <MaterialCommunityIcons name="check" size={20} color={color} />}
              onPress={() => apply("enable")}
            >
              {t("prod.turnOn", "Turn on")}
            </Button>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(20, 24, 31, 0.45)",
    justifyContent: "flex-end",
  },
  overlayWide: {
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  sheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 28,
  },
  sheetWide: {
    width: 520,
    borderRadius: 24,
    paddingTop: 20,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: C.border,
    marginTop: 4,
    marginBottom: 12,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: 20,
    fontWeight: "700",
    color: C.text,
  },
  closeButton: {
    width: 44,
    height: 44,
    marginRight: -10,
    alignItems: "center",
    justifyContent: "center",
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: C.textMuted,
    marginBottom: 18,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: C.textMuted,
    marginBottom: 8,
  },
  segment: {
    flexDirection: "row",
    gap: 4,
    padding: 4,
    borderRadius: 12,
    backgroundColor: C.segmentBg,
    marginBottom: 20,
  },
  segmentItem: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentItemActive: {
    backgroundColor: "#fff",
    elevation: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 2,
  },
  segmentLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: C.textMuted,
  },
  segmentLabelActive: {
    color: C.text,
  },
  actions: {
    flexDirection: "row",
    gap: 10,
  },
  actionButton: {
    flex: 1,
    borderRadius: 14,
  },
  offButton: {
    borderWidth: 1.5,
    borderColor: C.redBorder,
  },
  actionContent: {
    height: 52,
  },
  actionLabel: {
    fontSize: 16,
    fontWeight: "700",
  },
});
