import React, { useContext, useEffect, useState } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { LanguageContext } from "../Language";
import { translate, productColors as C } from "../products/productsUi";
import AcceptSheet, { AcceptFooter, acceptBodyStyles as body } from "./AcceptSheet";
import PrepTimeSelector, { clockAfter } from "./PrepTimeSelector";

function formatDelayTime(totalMinutes) {
  const safeMinutes = Math.max(0, Number(totalMinutes) || 0);
  const hours = Math.floor(safeMinutes / 60);
  const minutes = safeMinutes % 60;
  return `${hours}:${String(minutes).padStart(2, "0")}:00`;
}

/** "0:30:00" / "30" / 30 -> 30 (minutes). */
export function delayToMinutes(value) {
  if (typeof value === "number") return Math.max(0, Math.round(value));
  if (typeof value !== "string" || value === "") return 0;
  const parts = value.split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 1) return Math.max(0, parts[0]);
  return Math.max(0, Math.round(parts[0] * 60 + parts[1] + (parts[2] || 0) / 60));
}

const parseLocalDateTime = (value) => {
  if (!value || typeof value !== "string") return null;
  const date = new Date(value.replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? null : date;
};

const clockOf = (date) => `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;

/**
 * Schedule / postpone dialog for an unanswered order.
 *
 *  mode "schedule": the order gets delivery_scheduled = now + the chosen time.
 *  mode "postpone": for an order with a scheduled time; it is postponed until
 *    the chosen number of minutes before that time. minMinutes is the
 *    restaurant's minimum (scheduled delay_time), which the old picker applied
 *    silently; here it is the lowest value offered.
 *
 * onConfirm receives "H:MM:00" as before; the screen's handlers are unchanged.
 */
export default function OrdersModalTimePicker({
  visible,
  onClose,
  onConfirm,
  title,
  mode = "schedule",
  order = null,
  deliveryScheduled = null,
  minMinutes = 0,
  initialMinutes = 30,
  loading = false,
}) {
  const { width } = useWindowDimensions();
  const isWide = width >= 600;
  const { dictionary } = useContext(LanguageContext);
  const t = (key, fallback, vars) => translate(dictionary, key, fallback, vars);
  const isPostpone = mode === "postpone";
  const floor = isPostpone ? Math.max(5, delayToMinutes(minMinutes)) : 5;
  const startMinutes = Math.max(floor, Number(initialMinutes) || 0);
  const [selectedMinutes, setSelectedMinutes] = useState(startMinutes);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) {
      setSelectedMinutes(startMinutes);
      setBusy(false);
    }
  }, [visible, startMinutes]);

  const scheduledAt = isPostpone ? parseLocalDateTime(deliveryScheduled) : null;
  const postponeUntil = scheduledAt ? new Date(scheduledAt.getTime() - selectedMinutes * 60 * 1000) : null;
  const postponeInvalid = isPostpone && (!scheduledAt || !postponeUntil || postponeUntil.getTime() <= Date.now());

  const describe = (minutes) => {
    if (!isPostpone) {
      return t("orders.scheduledFor", "Scheduled for {time}", { time: clockAfter(minutes) });
    }
    if (!scheduledAt) return t("orders.noScheduledTime", "This order has no scheduled time");
    const until = new Date(scheduledAt.getTime() - minutes * 60 * 1000);
    return until.getTime() <= Date.now()
      ? t("orders.timeAlreadyPassed", "That time has already passed")
      : t("orders.postponedUntil", "Postponed until {time}", { time: clockOf(until) });
  };

  const isTakeaway = Number(order?.take_away) === 1;
  const chips = [];
  if (order) {
    chips.push({
      icon: isTakeaway ? "shopping-outline" : "moped-outline",
      text: isTakeaway ? (dictionary["orders.takeAway"] || "Takeaway") : t("orders.delivery", "Delivery"),
      tone: "blue",
    });
  }
  if (scheduledAt) {
    chips.push({
      icon: "calendar-clock",
      text: t("orders.scheduledChip", "Scheduled {time}", { time: clockOf(scheduledAt) }),
      tone: "amber",
    });
  }

  const sheetTitle = order
    ? (isPostpone
        ? t("orders.postponeOrderTitle", "Postpone order #{id}", { id: order.id })
        : t("orders.scheduleOrderTitle", "Schedule order #{id}", { id: order.id }))
    : (title || dictionary["orders.scheduleOrder"] || "Schedule Order");

  const confirmLabel = busy || loading
    ? t("orders.saving", "Saving…")
    : isPostpone
      ? (postponeInvalid
          ? t("orders.postpone", "Postpone")
          : t("orders.postponeUntilButton", "Postpone until {time}", { time: clockOf(postponeUntil) }))
      : t("orders.scheduleButton", "Schedule · {time}", { time: clockAfter(selectedMinutes) });

  const confirm = async () => {
    if (postponeInvalid || busy) return;
    setBusy(true);
    try {
      await onConfirm?.(formatDelayTime(selectedMinutes));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AcceptSheet
      visible={visible}
      onClose={onClose}
      title={sheetTitle}
      chips={chips}
      closeLabel={dictionary["close"] || "Close"}
    >
      <View style={body.wrapper}>
        <ScrollView style={body.body} contentContainerStyle={[body.bodyContent, isWide && body.bodyContentWide]}>
          <PrepTimeSelector
            value={selectedMinutes}
            onChange={setSelectedMinutes}
            defaultMinutes={isPostpone ? 0 : 30}
            allowNone={false}
            minMinutes={floor}
            label={isPostpone
              ? t("orders.postponeBefore", "How long before the scheduled time?")
              : t("orders.scheduleIn", "Schedule the order for")}
            describe={describe}
            hint={isPostpone
              ? t("orders.postponeHint", "The minimum is {min} min, set by the restaurant.", { min: floor })
              : t("orders.scheduleHint", "The order moves to Planned orders until then.")}
            dictionary={dictionary}
          />
        </ScrollView>
        <AcceptFooter
          onCancel={onClose}
          onAccept={confirm}
          label={confirmLabel}
          cancelLabel={dictionary["cancel"] || "Cancel"}
          loading={busy || loading}
          disabled={postponeInvalid}
          confirmColor={C.linkBlue}
          confirmIcon="calendar-clock"
        />
      </View>
    </AcceptSheet>
  );
}
