import React, { useContext, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, Linking, StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "react-native-paper";
import { WebView } from "react-native-webview";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { LanguageContext } from "../Language";
import { productColors as C, translate } from "../products/productsUi";

const COURIER_PROVIDERS = ["YANDEX", "WOLT", "GLOVO"];

const parseJson = (raw) => {
  if (raw && typeof raw === "object") return raw;
  if (typeof raw !== "string" || raw === "") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

/**
 * What the tracking panel can show for an order (same rules as the admin panel):
 * { url } for an https tracking link from any provider, { awaiting: true } for a
 * Yandex / Wolt / Glovo order whose courier has no link yet, or null.
 */
export function orderTrackingState(item, trackLink) {
  const link = trackLink ? String(trackLink) : "";
  if (/^https:\/\//i.test(link)) return { url: link };
  const provider = String(parseJson(item?.zapio_delivery_data)?.provider ?? "").toUpperCase();
  if (!link && COURIER_PROVIDERS.includes(provider)) return { awaiting: true };
  return null;
}

/**
 * "Delivery tracking" section on an accepted delivery order: the provider's live
 * tracking page inside the card (collapsed by default, loaded only when opened),
 * or a "waiting for a courier" state until the courier has a tracking link.
 */
export default function OrderTrackingPanel({ item, trackLink }) {
  const { dictionary } = useContext(LanguageContext);
  const t = (key, fallback, vars) => translate(dictionary, key, fallback, vars);
  const state = orderTrackingState(item, trackLink);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // A new link (courier assigned / changed) gets a fresh try.
  useEffect(() => {
    setFailed(false);
  }, [state?.url]);

  if (!state) return null;

  const reload = () => {
    setFailed(false);
    setReloadKey((k) => k + 1);
  };

  return (
    <View style={styles.wrap}>
      <TouchableOpacity
        style={styles.toggle}
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <View style={styles.toggleIcon}>
          <MaterialCommunityIcons name="crosshairs-gps" size={18} color={C.linkBlue} />
        </View>
        <Text style={styles.toggleText}>{t("orders.trackCourier", "Track the courier")}</Text>
        {state.awaiting && (
          <View style={styles.waitingPill}>
            <Text style={styles.waitingPillText} numberOfLines={1}>
              {t("orders.awaitingCourierTitle", "Waiting for a courier")}
            </Text>
          </View>
        )}
        <MaterialCommunityIcons name={open ? "chevron-up" : "chevron-down"} size={22} color={C.linkBlue} />
      </TouchableOpacity>

      {open && state.url && !failed && (
        <View style={styles.frame}>
          <WebView
            key={`${state.url}-${reloadKey}`}
            source={{ uri: state.url }}
            style={styles.web}
            startInLoadingState
            renderLoading={() => (
              <View style={styles.loading}>
                <ActivityIndicator size="large" color={C.linkBlue} />
              </View>
            )}
            javaScriptEnabled
            domStorageEnabled
            nestedScrollEnabled
            setSupportMultipleWindows={false}
            originWhitelist={["https://*"]}
            onError={() => setFailed(true)}
            onHttpError={(e) => {
              if (e?.nativeEvent?.statusCode >= 400) setFailed(true);
            }}
          />
          <View style={styles.frameActions}>
            <TouchableOpacity
              style={styles.frameBtn}
              onPress={() => Linking.openURL(state.url).catch(() => {})}
              accessibilityRole="link"
              accessibilityLabel={t("orders.openInBrowser", "Open in browser")}
            >
              <MaterialCommunityIcons name="open-in-new" size={20} color={C.text} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.frameBtn}
              onPress={reload}
              accessibilityRole="button"
              accessibilityLabel={t("orders.reloadTracking", "Reload tracking")}
            >
              <MaterialCommunityIcons name="refresh" size={20} color={C.text} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {open && state.url && failed && (
        <View style={styles.message}>
          <MaterialCommunityIcons name="map-marker-off-outline" size={32} color={C.textMuted} />
          <Text style={styles.messageTitle}>{t("orders.trackingLoadFailed", "Couldn't load the tracking page")}</Text>
          <View style={styles.messageActions}>
            <TouchableOpacity style={styles.secondaryBtn} onPress={reload} accessibilityRole="button">
              <MaterialCommunityIcons name="refresh" size={18} color={C.linkBlue} />
              <Text style={styles.secondaryBtnText}>{t("orders.tryAgain", "Try again")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={() => Linking.openURL(state.url).catch(() => {})}
              accessibilityRole="link"
            >
              <MaterialCommunityIcons name="open-in-new" size={18} color={C.linkBlue} />
              <Text style={styles.secondaryBtnText}>{t("orders.openInBrowser", "Open in browser")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {open && state.awaiting && <AwaitingCourier t={t} />}
    </View>
  );
}

function AwaitingCourier({ t }) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: 1800, easing: Easing.out(Easing.ease), useNativeDriver: true })
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const ring = {
    transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.8] }) }],
    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
  };

  return (
    <View style={styles.message} accessibilityRole="text" accessibilityLiveRegion="polite">
      <View style={styles.pulseBox}>
        <Animated.View style={[styles.pulseRing, ring]} />
        <View style={styles.pulseCircle}>
          <MaterialCommunityIcons name="moped-outline" size={30} color="#fff" />
        </View>
      </View>
      <Text style={styles.messageTitle}>{t("orders.awaitingCourierTitle", "Waiting for a courier")}</Text>
      <Text style={styles.messageText}>
        {t("orders.awaitingCourierText", "The tracking link will appear once a courier picks up the order and is on the way.")}
      </Text>
      <Text style={styles.messageHint}>{t("orders.trackingAutoUpdates", "This updates automatically.")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
  },
  toggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  toggleIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.chipBg,
  },
  toggleText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
    color: C.linkBlue,
  },
  waitingPill: {
    flexShrink: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: C.amberBg,
  },
  waitingPillText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    color: C.amberText,
  },
  frame: {
    height: 420,
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.screen,
  },
  web: {
    flex: 1,
    backgroundColor: C.screen,
  },
  loading: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.screen,
  },
  frameActions: {
    position: "absolute",
    top: 8,
    right: 8,
    flexDirection: "row",
    gap: 8,
  },
  frameBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.95)",
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
  },
  message: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 20,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: C.screen,
  },
  messageTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
    color: C.text,
    textAlign: "center",
  },
  messageText: {
    fontSize: 14,
    lineHeight: 20,
    color: C.textMuted,
    textAlign: "center",
  },
  messageHint: {
    fontSize: 12,
    lineHeight: 16,
    color: C.textMuted,
    textAlign: "center",
  },
  messageActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
    marginTop: 4,
  },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: "#fff",
  },
  secondaryBtnText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
    color: C.linkBlue,
  },
  pulseBox: {
    width: 72,
    height: 72,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  pulseRing: {
    position: "absolute",
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: C.linkBlue,
  },
  pulseCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.linkBlue,
  },
});
