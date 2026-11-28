import React from "react";
import { View, Pressable, ActivityIndicator, StyleSheet } from "react-native";
import { Text } from "react-native-paper";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";

// Shared look for the Products and Ingredients screens. The blue, green and
// red are the app's existing colours; the darker shades are used only where
// coloured text sits on a light background, so it stays readable.
export const productColors = {
  blue: "#3490dc",
  linkBlue: "#2779bd",
  darkBlue: "#1c5d93",
  green: "#2fa360",
  screen: "#f4f5f7",
  card: "#ffffff",
  cardBorder: "#e6e8eb",
  searchBg: "#ebedf0",
  segmentBg: "#e4e7eb",
  text: "#202124",
  textMuted: "#5f6368",
  grey: "#8d939b",
  border: "#d5d9df",
  divider: "#eceef1",
  dividerSoft: "#f1f2f4",
  disabledBg: "#f4f5f7",
  chipBg: "#e8f1fb",
  greenBg: "#e6f4ec",
  greenBorder: "#bfe3cd",
  greenText: "#1e7a46",
  amberBg: "#fff3d6",
  amberBorder: "#f2c66d",
  amberText: "#8a5300",
  redBg: "#fdecec",
  redBorder: "#f3c1bc",
  redText: "#b42318",
  barOff: "#e2e5e9",
  snackBg: "#323232",
  snackAction: "#9fd0f7",
};

const C = productColors;

const STATUS_STYLES = {
  available: { bg: C.greenBg, fg: C.greenText },
  partial: { bg: C.amberBg, fg: C.amberText },
  disabled: { bg: C.redBg, fg: C.redText },
};

/** Pill colours for a product or option-group status. */
export function statusStyle(status) {
  if (status === "available") return STATUS_STYLES.available;
  if (status === "disabled") return STATUS_STYLES.disabled;
  return STATUS_STYLES.partial;
}

/** dictionary[key] (or the English fallback) with {name} placeholders filled. */
export function translate(dictionary, key, fallback, vars) {
  let text = dictionary?.[key] || fallback;
  if (vars) {
    Object.keys(vars).forEach((name) => {
      text = text.split(`{${name}}`).join(String(vars[name]));
    });
  }
  return text;
}

/** 18.5 -> "18.50"; null when the value is not a number. */
export function formatPrice(price) {
  const value = Number(price);
  return Number.isFinite(value) ? value.toFixed(2) : null;
}

// Soft tile colours, picked by product id so a product keeps its colour.
const THUMB_TINTS = [
  { bg: "#fdeee3", fg: "#a14a17" },
  { bg: "#fde8e8", fg: "#b42318" },
  { bg: "#fff3d6", fg: "#8a5300" },
  { bg: "#e6f4ec", fg: "#1e7a46" },
  { bg: "#e8f1fb", fg: "#2779bd" },
  { bg: "#f1e9fb", fg: "#6b3fa0" },
];

/**
 * Placeholder tile in place of a product photo (the products API sends no image).
 */
export function ProductThumb({ id, size = 56, muted = false }) {
  const tint = muted ? { bg: C.divider, fg: C.grey } : THUMB_TINTS[Math.abs(Number(id) || 0) % THUMB_TINTS.length];
  return (
    <View
      style={[styles.thumb, { width: size, height: size, borderRadius: Math.round(size * 0.22), backgroundColor: tint.bg }]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <MaterialCommunityIcons name="silverware-fork-knife" size={Math.round(size * 0.45)} color={tint.fg} />
    </View>
  );
}

/**
 * One sales channel (QR menu / Online) as a pill button: green with a check
 * when shown, grey with a crossed eye when hidden, flat grey when the whole
 * product is off.
 */
export function ChannelChip({ label, on, disabled, pending, onPress, accessibilityLabel }) {
  const tone = disabled
    ? { bg: C.disabledBg, border: C.divider, fg: C.grey }
    : on
      ? { bg: C.greenBg, border: C.greenBorder, fg: C.greenText }
      : { bg: C.card, border: C.border, fg: C.textMuted };

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || pending}
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled: disabled || pending, busy: pending }}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: tone.bg, borderColor: tone.border },
        pressed && styles.pressed,
      ]}
    >
      {pending ? (
        <ActivityIndicator size="small" color={tone.fg} style={styles.chipSpinner} />
      ) : (
        <MaterialCommunityIcons name={on ? "check" : "eye-off-outline"} size={16} color={tone.fg} />
      )}
      <Text style={[styles.chipText, { color: tone.fg }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  thumb: {
    alignItems: "center",
    justifyContent: "center",
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1,
    flexShrink: 1,
  },
  chipSpinner: {
    width: 16,
    height: 16,
    transform: [{ scale: 0.7 }],
  },
  chipText: {
    fontSize: 13,
    fontWeight: "600",
    flexShrink: 1,
  },
  pressed: {
    opacity: 0.7,
  },
});
