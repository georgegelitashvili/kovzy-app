import React from "react";
import { StyleSheet, View, Modal, Text, TouchableOpacity, Pressable, KeyboardAvoidingView, Platform, useWindowDimensions } from "react-native";
import { Button } from "react-native-paper";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { productColors as C } from "../products/productsUi";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// The accept button's green and the reject button's red: the app's colours,
// darkened so white text on them is readable.
export const ACCEPT_GREEN = "#1d8047";
export const REJECT_RED = "#b42318";

const CHIP_TONES = {
  blue: { bg: C.chipBg, fg: "#1f4f7a" },
  neutral: { bg: C.dividerSoft, fg: C.text },
  amber: { bg: C.amberBg, fg: C.amberText },
};

/**
 * The accept-order dialog shell shared by online and QR orders: a bottom sheet
 * on phones, a centred dialog on tablets, with the order title, close button
 * and a row of info chips ({ text, icon?, tone? }). The body goes in children.
 */
export default function AcceptSheet({ visible, onClose, title, chips = [], closeLabel = "Close", children }) {
  const { width } = useWindowDimensions();
  const isWide = width >= 600;
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      animationType={isWide ? "fade" : "slide"}
      transparent={true}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={[styles.overlay, isWide && styles.overlayWide, { paddingTop: insets.top + (isWide ? 24 : 8), paddingBottom: isWide ? insets.bottom + 24 : 0 }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={closeLabel} />
        <View
          style={[styles.sheet, isWide ? styles.sheetWide : styles.sheetPhone, { maxHeight: isWide ? "100%" : "96%" }, !isWide && { paddingBottom: insets.bottom }]}
          accessibilityViewIsModal
        >
          <View style={[styles.header, isWide && styles.headerWide]}>
            {!isWide && <View style={styles.handle} />}
            <View style={styles.titleRow}>
              <Text style={styles.title} accessibilityRole="header">{title}</Text>
              <TouchableOpacity
                style={styles.close}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={closeLabel}
              >
                <MaterialCommunityIcons name="close" size={24} color={C.textMuted} />
              </TouchableOpacity>
            </View>
            {chips.length > 0 && (
              <View style={styles.chipRow}>
                {chips.map((chip, index) => {
                  const tone = CHIP_TONES[chip.tone] ?? CHIP_TONES.neutral;
                  return (
                    <View key={`${chip.text}-${index}`} style={[styles.chip, { backgroundColor: tone.bg }]}>
                      {!!chip.icon && <MaterialCommunityIcons name={chip.icon} size={16} color={tone.fg} />}
                      <Text style={[styles.chipText, { color: tone.fg }]} numberOfLines={1}>{chip.text}</Text>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
          {children}
        </View>
      </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * Cancel + the confirm button at the bottom of the order dialogs. Green Accept by
 * default; the reject dialog passes REJECT_RED, a close icon and equal widths.
 */
export function AcceptFooter({
  onCancel,
  onAccept,
  label,
  cancelLabel = "Cancel",
  loading = false,
  disabled = false,
  confirmColor = ACCEPT_GREEN,
  confirmIcon = "check",
  equalWidth = false,
}) {
  const { width } = useWindowDimensions();
  const isWide = width >= 600;

  return (
    <View style={[styles.footer, isWide && styles.footerWide]}>
      <Button
        mode="outlined"
        style={styles.cancelButton}
        contentStyle={styles.footerButtonContent}
        labelStyle={styles.cancelLabel}
        textColor={C.text}
        disabled={loading}
        onPress={onCancel}
      >
        {cancelLabel}
      </Button>
      <Button
        mode="contained"
        buttonColor={confirmColor}
        textColor="#fff"
        style={[styles.acceptButton, equalWidth && styles.equalWidth]}
        contentStyle={styles.footerButtonContent}
        labelStyle={styles.acceptLabel}
        icon={loading ? undefined : confirmIcon}
        loading={loading}
        disabled={disabled || loading}
        onPress={onAccept}
      >
        {label}
      </Button>
    </View>
  );
}

export const acceptBodyStyles = StyleSheet.create({
  wrapper: {
    flexShrink: 1,
  },
  body: {
    flexGrow: 0,
    flexShrink: 1,
  },
  bodyContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
    gap: 16,
  },
  bodyContentWide: {
    paddingHorizontal: 24,
  },
});

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0, 0, 0, 0.5)",
  },
  overlayWide: {
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  sheet: {
    backgroundColor: "#fff",
    overflow: "hidden",
    elevation: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
  },
  sheetPhone: {
    width: "100%",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },
  sheetWide: {
    width: 540,
    maxWidth: "100%",
    borderRadius: 18,
  },
  header: {
    paddingTop: 8,
    paddingHorizontal: 20,
    paddingBottom: 14,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: C.divider,
  },
  headerWide: {
    paddingTop: 18,
  },
  handle: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: C.border,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "700",
    color: "#000",
  },
  close: {
    width: 44,
    height: 44,
    marginRight: -10,
    alignItems: "center",
    justifyContent: "center",
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 14,
    maxWidth: "100%",
  },
  chipText: {
    fontSize: 13,
    fontWeight: "500",
  },
  footer: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 20,
    borderTopWidth: 1,
    borderTopColor: C.divider,
    backgroundColor: "#fff",
  },
  footerWide: {
    paddingHorizontal: 24,
  },
  footerButtonContent: {
    height: 54,
  },
  cancelButton: {
    flex: 1,
    borderRadius: 14,
    borderColor: C.border,
    borderWidth: 1.5,
  },
  cancelLabel: {
    fontSize: 16,
    fontWeight: "500",
  },
  acceptButton: {
    flex: 2,
    borderRadius: 14,
  },
  equalWidth: {
    flex: 1,
  },
  acceptLabel: {
    fontSize: 16,
    fontWeight: "700",
  },
});
