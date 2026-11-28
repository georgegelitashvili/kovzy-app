import React, { useMemo } from "react";
import { StyleSheet, View, Pressable } from "react-native";
import { Text } from "react-native-paper";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { productColors as C, translate } from "../products/productsUi";

const STEP = 5;
const MAX_MINUTES = 240;
const BASE_PRESETS = [10, 15, 20, 30, 45, 60, 90];

/** "14:35" for now + minutes. */
export function clockAfter(minutes) {
  const date = new Date(Date.now() + minutes * 60 * 1000);
  const h = date.getHours();
  const m = date.getMinutes();
  return `${h}:${m < 10 ? "0" : ""}${m}`;
}

/** Eight presets: the base list plus the merchant's default (or 120 when it is already there). */
function presetsFor(defaultMinutes) {
  if (!defaultMinutes || BASE_PRESETS.includes(defaultMinutes)) {
    return [...BASE_PRESETS, 120];
  }
  return [...BASE_PRESETS, defaultMinutes].sort((a, b) => a - b);
}

/**
 * Preparation / delivery time for the accept dialog: a readout with the clock
 * time, −/+ in 5-minute steps, one-tap presets and "don't send a time" (0).
 * The value is what the backend receives as orderDelyTime (0 = nothing sent).
 *
 * mode: "takeaway" | "delivery" | "table" (QR orders); defaults from takeAway.
 * smsAvailable: false when the customer left no phone number, so no SMS goes out.
 *
 * Other dialogs (schedule / postpone) reuse it with:
 *   label        section label instead of the mode's
 *   describe     (minutes) => text under the readout, instead of "Ready at …"
 *   minMinutes   the lowest value allowed (presets below it are hidden)
 *   allowNone    false hides "Don't send a time" (0)
 *   hint         text for the note at the bottom; null hides it (default: the SMS note)
 */
export default function PrepTimeSelector({
  value,
  onChange,
  defaultMinutes = 0,
  takeAway,
  mode,
  smsAvailable = true,
  label: labelOverride,
  describe,
  minMinutes = 0,
  allowNone = true,
  hint,
  dictionary,
}) {
  const t = (key, fallback, vars) => translate(dictionary, key, fallback, vars);
  const floor = Math.max(allowNone ? 0 : STEP, Number(minMinutes) || 0);
  const presets = useMemo(
    () => presetsFor(defaultMinutes).filter((preset) => preset >= floor),
    [defaultMinutes, floor]
  );
  const minutes = Math.max(allowNone ? 0 : floor, Number(value) || 0);
  const kind = mode || (takeAway === 1 ? "takeaway" : "delivery");
  const showsReadyAt = kind !== "delivery";
  const unit = t("orders.minutesShort", "min");
  const label = labelOverride || (kind === "table"
    ? t("orders.readyIn", "Ready in")
    : kind === "takeaway"
      ? t("orders.readyForPickupIn", "Ready for pickup in")
      : t("orders.deliveryTimeForCustomer", "Delivery time for the customer"));
  const time = clockAfter(minutes);
  const atFloor = allowNone ? minutes === 0 : minutes <= floor;

  const set = (next) => {
    const lowest = allowNone ? 0 : floor;
    // Below the floor (but not 0 when "none" is allowed) snaps to the floor.
    const value = next > 0 && next < floor ? floor : next;
    onChange(Math.min(MAX_MINUTES, Math.max(lowest, value)));
  };

  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>{label}</Text>

      <View style={styles.readoutRow}>
        <Pressable
          style={({ pressed }) => [styles.stepButton, atFloor && styles.disabled, pressed && styles.pressed]}
          disabled={atFloor}
          onPress={() => set(minutes - STEP)}
          accessibilityRole="button"
          accessibilityLabel={t("orders.fiveLess", "5 minutes less")}
        >
          <MaterialCommunityIcons name="minus" size={24} color={C.text} />
        </Pressable>

        <View style={styles.readout} accessibilityLiveRegion="polite">
          <Text style={[styles.readoutValue, minutes === 0 && styles.readoutValueOff]}>
            {minutes === 0 ? t("orders.noTime", "No time") : `${minutes} ${unit}`}
          </Text>
          <Text style={styles.readoutSub}>
            {describe
              ? describe(minutes)
              : minutes === 0
              ? t("orders.noTimeSent", "No time is sent")
              : showsReadyAt
                ? t("orders.readyAt", "Ready at {time}", { time })
                : t("orders.arrivesAt", "Arrives about {time}", { time })}
          </Text>
        </View>

        <Pressable
          style={({ pressed }) => [styles.stepButton, minutes >= MAX_MINUTES && styles.disabled, pressed && styles.pressed]}
          disabled={minutes >= MAX_MINUTES}
          onPress={() => set(minutes + STEP)}
          accessibilityRole="button"
          accessibilityLabel={t("orders.fiveMore", "5 minutes more")}
        >
          <MaterialCommunityIcons name="plus" size={24} color={C.text} />
        </Pressable>
      </View>

      <View style={styles.presetGrid} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {presets.map((preset) => {
          const active = minutes === preset;
          const isDefault = preset === defaultMinutes;
          return (
            <Pressable
              key={preset}
              style={({ pressed }) => [styles.preset, active && styles.presetActive, pressed && styles.pressed]}
              onPress={() => set(preset)}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
            >
              <Text style={[styles.presetText, active && styles.presetTextActive]}>{`${preset} ${unit}`}</Text>
              {isDefault && (
                <Text style={[styles.presetSub, active && styles.presetTextActive]}>
                  {t("orders.defaultShort", "default")}
                </Text>
              )}
            </Pressable>
          );
        })}
        {allowNone && (
          <Pressable
            style={({ pressed }) => [styles.noTime, minutes === 0 && styles.presetActive, pressed && styles.pressed]}
            onPress={() => set(0)}
            accessibilityRole="radio"
            accessibilityState={{ checked: minutes === 0 }}
          >
            <Text style={[styles.noTimeText, minutes === 0 && styles.presetTextActive]}>
              {t("orders.dontSendTime", "Don’t send a time")}
            </Text>
          </Pressable>
        )}
      </View>

      {hint !== null && (
        <View style={styles.hint}>
          <MaterialCommunityIcons
            name={hint !== undefined ? "information-outline" : "message-text-outline"}
            size={16}
            color={C.textMuted}
          />
          <Text style={styles.hintText}>
            {hint !== undefined
              ? hint
              : !smsAvailable
                ? t("orders.noSmsNoPhone", "No SMS is sent: the customer left no phone number.")
                : minutes === 0
                  ? t("orders.smsNoTimeHint", "The customer gets a confirmation without a time.")
                  : t("orders.smsTimeHint", "The customer gets this time by SMS.")}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 10,
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: "500",
    color: C.textMuted,
  },
  readoutRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: 14,
    backgroundColor: C.screen,
  },
  stepButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1.5,
    borderColor: C.border,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  readout: {
    flex: 1,
    alignItems: "center",
  },
  readoutValue: {
    fontSize: 40,
    lineHeight: 46,
    fontWeight: "700",
    color: "#000",
  },
  readoutValueOff: {
    fontSize: 30,
    color: C.textMuted,
  },
  readoutSub: {
    fontSize: 14,
    color: C.textMuted,
  },
  presetGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  preset: {
    // Four per row: 100% minus the three 8px gaps, split four ways.
    flexBasis: "22%",
    flexGrow: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: C.border,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  presetActive: {
    borderWidth: 2,
    borderColor: C.linkBlue,
    backgroundColor: C.chipBg,
  },
  presetText: {
    fontSize: 15,
    fontWeight: "500",
    color: C.text,
  },
  presetTextActive: {
    color: "#1f5f99",
    fontWeight: "700",
  },
  presetSub: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "500",
    color: C.textMuted,
  },
  noTime: {
    flexBasis: "100%",
    height: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: C.border,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  noTimeText: {
    fontSize: 14,
    fontWeight: "500",
    color: C.textMuted,
  },
  hint: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  hintText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: C.textMuted,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.7,
  },
});
