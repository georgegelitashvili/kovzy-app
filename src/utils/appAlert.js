import React, { useContext, useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { Text } from "react-native-paper";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { LanguageContext } from "../components/Language";
import { productColors as C } from "../components/products/productsUi";

/**
 * The app's styled alert, a drop-in for React Native's Alert.alert:
 *   appAlert(title, message, buttons?, options?)
 * buttons: [{ text, onPress, style: "default" | "cancel" | "destructive" }]
 * options: { cancelable, onDismiss, kind: "info" | "success" | "error" | "warning" | "confirm" }
 * Shown by <AppAlertHost/> (mounted once near the app root); alerts raised
 * while one is open wait their turn.
 */
const queue = [];
const listeners = new Set();
const notify = () => listeners.forEach((listener) => listener(queue[0] || null));

export function appAlert(title, message, buttons, options = {}) {
  queue.push({
    id: `${Date.now()}-${Math.random()}`,
    title: title == null ? "" : String(title),
    message: message == null ? "" : String(message),
    buttons: Array.isArray(buttons) && buttons.length ? buttons : null,
    options: options || {},
  });
  if (queue.length === 1) notify();
}

const KINDS = {
  info: { icon: "information-outline", bg: "#e8f1fb", fg: "#1a5fb4" },
  success: { icon: "check-circle-outline", bg: "#e6f4ec", fg: "#1e7a46" },
  error: { icon: "alert-circle-outline", bg: "#fde8e8", fg: "#b42318" },
  warning: { icon: "alert-outline", bg: "#fdf1dc", fg: "#7a4a00" },
  confirm: { icon: "help-circle-outline", bg: "#fdf1dc", fg: "#7a4a00" },
};

export function AppAlertHost() {
  const { dictionary } = useContext(LanguageContext);
  const { width } = useWindowDimensions();
  // Mounted above the navigators: read the insets if a provider is there, else none.
  const insets = useContext(SafeAreaInsetsContext) || { top: 0, bottom: 0 };
  const [current, setCurrent] = useState(queue[0] || null);

  useEffect(() => {
    listeners.add(setCurrent);
    setCurrent(queue[0] || null);
    return () => listeners.delete(setCurrent);
  }, []);

  if (!current) return null;

  const buttons = current.buttons || [{ text: dictionary?.["okay"] || "OK" }];
  const cancelButton = buttons.find((b) => b?.style === "cancel");
  const kindName = current.options.kind
    || (buttons.some((b) => b?.style === "destructive") ? "warning" : buttons.length > 1 ? "confirm" : "info");
  const kind = KINDS[kindName] || KINDS.info;
  const stacked = buttons.length > 2 || width < 360;

  const close = (button) => {
    queue.shift();
    notify();
    if (button) {
      button.onPress?.();
    } else {
      current.options.onDismiss?.();
    }
  };

  // Back button / tap outside: the cancel button if there is one; otherwise
  // only when the alert is cancelable (a single-button alert presses it).
  const onRequestClose = () => {
    if (cancelButton) close(cancelButton);
    else if (current.options.cancelable) close(null);
    else if (buttons.length === 1) close(buttons[0]);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onRequestClose} statusBarTranslucent>
      <View style={[styles.overlay, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={current.options.cancelable ? onRequestClose : undefined}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <View
          style={[styles.card, { width: Math.min(width - 32, 420) }]}
          accessibilityViewIsModal
          accessibilityLiveRegion="assertive"
        >
          <View style={[styles.iconCircle, { backgroundColor: kind.bg }]}>
            <MaterialCommunityIcons name={kind.icon} size={30} color={kind.fg} />
          </View>
          {!!current.title && (
            <Text style={styles.title} accessibilityRole="header">{current.title}</Text>
          )}
          {!!current.message && <Text style={styles.message}>{current.message}</Text>}

          <View style={[styles.buttons, stacked && styles.buttonsStacked]}>
            {buttons.map((button, index) => {
              const isCancel = button?.style === "cancel";
              const isDestructive = button?.style === "destructive";
              const filled = !isCancel && (buttons.length === 1 || index === buttons.length - 1 || isDestructive);
              const fill = isDestructive ? "#b42318" : "#1d8047";
              return (
                <TouchableOpacity
                  key={`${button?.text}-${index}`}
                  style={[
                    styles.button,
                    !stacked && styles.buttonFlex,
                    filled ? { backgroundColor: fill, borderColor: fill } : styles.buttonOutline,
                    !filled && isDestructive && { borderColor: "#f3c1bc" },
                  ]}
                  onPress={() => close(button)}
                  accessibilityRole="button"
                >
                  <Text
                    style={[
                      styles.buttonText,
                      { color: filled ? "#fff" : isDestructive ? "#b42318" : C.text },
                    ]}
                    numberOfLines={2}
                  >
                    {button?.text || dictionary?.["okay"] || "OK"}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    backgroundColor: "rgba(20, 24, 31, 0.5)",
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    paddingTop: 24,
    paddingHorizontal: 20,
    paddingBottom: 20,
    alignItems: "center",
    gap: 10,
    elevation: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  title: {
    fontSize: 19,
    lineHeight: 26,
    fontWeight: "700",
    color: C.text,
    textAlign: "center",
  },
  message: {
    fontSize: 15,
    lineHeight: 22,
    color: "#3c4043",
    textAlign: "center",
  },
  buttons: {
    alignSelf: "stretch",
    flexDirection: "row",
    gap: 10,
    marginTop: 10,
  },
  buttonsStacked: {
    flexDirection: "column-reverse",
  },
  button: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  buttonFlex: {
    flex: 1,
  },
  buttonOutline: {
    backgroundColor: "#fff",
    borderColor: C.border,
  },
  buttonText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
    textAlign: "center",
  },
});
