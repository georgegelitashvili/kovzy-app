import React, { useContext, useEffect, useState } from "react";
import { StyleSheet, View, TouchableOpacity, Linking } from "react-native";
import { Text } from "react-native-paper";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import OrdersDetail from "../OrdersDetail";
import OrderTrackingPanel, { orderTrackingState } from "./OrderTrackingPanel";
import { LanguageContext } from "../Language";
import { productColors as C, translate } from "../products/productsUi";

// The backend stores this when a QR customer skipped the phone field.
const NO_PHONE = "not provided";

// One shared minute tick for every card, so "N min ago" stays current without
// a timer per card.
const tickListeners = new Set();
let tickTimer = null;
function useMinuteTick() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const listener = () => setTick((n) => n + 1);
    tickListeners.add(listener);
    if (!tickTimer) {
      tickTimer = setInterval(() => tickListeners.forEach((fn) => fn()), 60 * 1000);
    }
    return () => {
      tickListeners.delete(listener);
      if (tickListeners.size === 0 && tickTimer) {
        clearInterval(tickTimer);
        tickTimer = null;
      }
    };
  }, []);
}

/** "2026-11-24 14:02:10" (server local time) -> Date, or null. */
export function parseOrderDate(value) {
  if (!value || typeof value !== "string") return null;
  const date = new Date(value.replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? null : date;
}

// Order type chip colours: delivery blue, takeaway amber, table purple, scheduled neutral.
const TYPE_TONES = {
  delivery: { bg: "#dbeafb", fg: "#174a7c" },
  takeaway: { bg: "#ffe7c2", fg: "#7a4300" },
  table: { bg: "#ece3fa", fg: "#5b2f94" },
  scheduled: { bg: "#e4e7eb", fg: "#202124" },
};

const STATUS_TONES = {
  green: { bg: C.greenBg, fg: C.greenText },
  red: { bg: C.redBg, fg: C.redText },
  blue: { bg: C.chipBg, fg: "#1f4f7a" },
  teal: { bg: "#d5f2ee", fg: "#0b5c55" },
  grey: { bg: "#e4e7eb", fg: "#3c4043" },
};

const clockOf = (date) => `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;

/**
 * Order status chip (orders.status) shared by the order logs and the QR order lists.
 */
export function orderStatusChip(status, dictionary = {}) {
  const value = Number(status);
  if (value === 2) return { text: dictionary["filter.prepared"] || "Prepared", tone: "green", icon: "check-circle-outline" };
  if (value === -1) return { text: dictionary["filter.cancelled"] || "Cancelled", tone: "red", icon: "close-circle-outline" };
  if (value === 1) return { text: dictionary["filter.accepted"] || "Accepted", tone: "teal", icon: "chef-hat" };
  return { text: dictionary["filter.pending"] || "Pending", tone: "grey", icon: "progress-clock" };
}

/**
 * Order type chip shared by the order card and the new-order popup:
 * delivery / takeaway / QR table, or "Scheduled hh:mm"; each with its own colours.
 */
export function orderTypeChip(item, { isQr, t, dictionary = {} }) {
  const scheduledAt = parseOrderDate(item?.delivery_scheduled);
  let chip;
  if (scheduledAt) {
    chip = { text: t("orders.scheduledChip", "Scheduled {time}", { time: clockOf(scheduledAt) }), icon: "calendar-clock", tone: "scheduled" };
  } else if (isQr) {
    chip = { text: `${dictionary["orders.table"] || "Table"} ${item?.table_number ?? ""}`.trim(), icon: "table-furniture", tone: "table" };
  } else if (Number(item?.take_away) === 1) {
    chip = { text: dictionary["orders.takeAway"] || "Takeaway", icon: "storefront-outline", tone: "takeaway" };
  } else {
    chip = { text: t("orders.delivery", "Delivery"), icon: "moped-outline", tone: "delivery" };
  }
  return { ...chip, colors: TYPE_TONES[chip.tone] };
}

/**
 * Payment as a status: paid online (the order has a transaction) or money
 * still to collect (cash / pay on receipt), followed by the payment method.
 */
export function orderPayPill(item, { isQr, t }) {
  const paidOnline = !!item?.transaction_id;
  const label = paidOnline
    ? t("orders.paidPill", "Paid")
    : isQr
      ? t("orders.payAtTable", "Pay at the table")
      : Number(item?.take_away) === 1
        ? t("orders.payAtPickup", "Pay at pickup")
        : t("orders.collectOnDelivery", "Collect on delivery");
  return {
    icon: paidOnline ? "credit-card-check-outline" : "cash",
    text: [label, item?.payment_type ? String(item.payment_type) : ""].filter(Boolean).join(" · "),
    bg: paidOnline ? C.greenBg : C.amberBg,
    fg: paidOnline ? C.greenText : C.amberText,
  };
}

const money = (value) => {
  const raw = String(value ?? "").replace(/,/g, "").trim();
  if (raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n.toFixed(2) : null;
};

/**
 * The order card shared by the order lists (pending / accepted / postponed,
 * online and QR). Shows the essentials in the header, then — when open —
 * the comment, customer details, the items (all options shown), the price
 * breakdown and the screen's own action buttons (children).
 *
 * kind: "online" | "qr";  waitAlert: colour the waiting time after 10 / 20 min.
 * showTimeline: adds the "Order timeline" box (reports): received time, the
 *   final status time (the order's last change) and the time between them.
 * timeMode: "ago" ("14:02 · 8 min ago") or "date" ("24.11 · 14:02", for the
 *   order log, where orders are days old).
 * highlighted: draws a green outline (the order opened from the new-order popup).
 * liveTracking: also show the "Delivery tracking" panel (accepted delivery orders).
 * statusChip: optional { text, tone: "green" | "red" | "blue" | "teal" | "grey", icon? }.
 */
export default function OrderCardFrame({
  item,
  currency = "",
  fees = [],
  isOpen = true,
  onToggle,
  kind = "online",
  waitAlert = true,
  orderData,
  detailsLoading = false,
  trackLink = null,
  liveTracking = false,
  disabled = false,
  timeMode = "ago",
  showTimeline = false,
  statusChip = null,
  highlighted = false,
  children,
}) {
  useMinuteTick();
  const { dictionary } = useContext(LanguageContext);
  const t = (key, fallback, vars) => translate(dictionary, key, fallback, vars);
  const unit = currency ? ` ${currency}` : "";

  const isQr = kind === "qr";
  const isTakeaway = Number(item.take_away) === 1;
  const scheduledAt = parseOrderDate(item.delivery_scheduled);

  const typeChip = orderTypeChip(item, { isQr, t, dictionary });
  const payPill = orderPayPill(item, { isQr, t });

  // Waiting time since the order came in.
  const createdAt = parseOrderDate(item.created_at);
  const minutesAgo = createdAt ? Math.floor((Date.now() - createdAt.getTime()) / 60000) : null;
  const plausible = minutesAgo !== null && minutesAgo >= 0 && minutesAgo < 24 * 60;
  let waitTone = "grey";
  if (waitAlert && plausible && minutesAgo >= 20) waitTone = "red";
  else if (waitAlert && plausible && minutesAgo >= 10) waitTone = "amber";
  const dateLabel = createdAt
    ? `${String(createdAt.getDate()).padStart(2, "0")}.${String(createdAt.getMonth() + 1).padStart(2, "0")} · ${clockOf(createdAt)}`
    : null;
  if (timeMode === "date") waitTone = "grey";
  // Always labelled "Received …" so it reads as when the order came in, not a deadline.
  const waitLabel = !createdAt
    ? null
    : timeMode === "date"
      ? t("orders.receivedAt", "Received {time}", { time: dateLabel })
      : !plausible
      ? t("orders.receivedAt", "Received {time}", { time: clockOf(createdAt) })
      : minutesAgo < 1
        ? t("orders.receivedJustNow", "Received {time} · just now", { time: clockOf(createdAt) })
        : t("orders.receivedAgo", "Received {time} · {min} min ago", { time: clockOf(createdAt), min: minutesAgo });

  const name = [item.firstname, item.lastname].filter(Boolean).join(" ").trim();
  const phone = item.phone_number && item.phone_number !== NO_PHONE ? String(item.phone_number) : "";
  const total = money(item.total_cost);

  // Price breakdown: only rows that apply.
  const prices = [];
  const realPrice = money(item.real_price);
  const price = money(item.price);
  if (realPrice !== null) prices.push({ label: t("orders.itemsLabel", "Items"), value: `${realPrice}${unit}` });
  if (realPrice !== null && price !== null && Number(price) < Number(realPrice)) {
    prices.push({ label: t("orders.discountLabel", "Discount"), value: `−${(Number(realPrice) - Number(price)).toFixed(2)}${unit}`, tone: "green" });
  }
  const delivery = Number(item.delivery_price) || 0;
  if (delivery > 0) prices.push({ label: t("orders.deliveryLabel", "Delivery"), value: `${delivery.toFixed(2)}${unit}` });
  const serviceFee = (Number(item.service_fee) || 0) / 100;
  if (serviceFee > 0) {
    let feeLines = [];
    try {
      const feeData = JSON.parse(item.fees_details || "{}");
      feeLines = (fees || []).filter((fee) => feeData[fee.id]).map((fee) => ({
        label: fee.value,
        value: `${Number(feeData[fee.id]).toFixed(2)}${unit}`,
      }));
    } catch {
      feeLines = [];
    }
    prices.push({ label: t("orders.serviceFeeLabel", "Service fee"), value: `${serviceFee.toFixed(2)}${unit}`, sub: feeLines });
  }
  const tip = Number(item.tip) || 0;
  if (tip > 0) prices.push({ label: t("orders.tipLabel", "Tip"), value: `${tip.toFixed(2)}${unit}` });

  const chipTone = typeChip.colors;
  const waitColors = waitTone === "red"
    ? { bg: C.redBg, fg: C.redText }
    : waitTone === "amber"
      ? { bg: C.amberBg, fg: C.amberText }
      : { bg: C.dividerSoft, fg: C.textMuted };

  return (
    <View style={[styles.card, highlighted && styles.cardHighlighted]}>
      <TouchableOpacity
        style={styles.header}
        onPress={() => !disabled && onToggle?.(item.id)}
        disabled={disabled || !onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
      >
        <View style={styles.headerRow}>
          <Text style={styles.orderNo}>#{item.id}</Text>
          <View style={styles.spacer} />
          {total !== null && <Text style={styles.total}>{`${total}${unit}`}</Text>}
          {!!onToggle && (
            <MaterialCommunityIcons name={isOpen ? "chevron-up" : "chevron-down"} size={24} color={C.textMuted} />
          )}
        </View>
        <View style={[styles.headerRow, styles.headerRowWrap]}>
          <View style={[styles.chip, styles.typeChip, { backgroundColor: chipTone.bg }]}>
            <MaterialCommunityIcons name={typeChip.icon} size={17} color={chipTone.fg} />
            <Text style={[styles.chipText, styles.typeChipText, { color: chipTone.fg }]} numberOfLines={1}>{typeChip.text}</Text>
          </View>
          {!!waitLabel && (
            <View style={[styles.chip, { backgroundColor: waitColors.bg }]}>
              <MaterialCommunityIcons name="history" size={15} color={waitColors.fg} />
              <Text style={[styles.chipText, { color: waitColors.fg }]}>{waitLabel}</Text>
            </View>
          )}
          {!!statusChip && (
            <View style={[styles.chip, styles.typeChip, { backgroundColor: STATUS_TONES[statusChip.tone]?.bg ?? C.dividerSoft }]}>
              {!!statusChip.icon && (
                <MaterialCommunityIcons name={statusChip.icon} size={17} color={STATUS_TONES[statusChip.tone]?.fg ?? C.textMuted} />
              )}
              <Text style={[styles.chipText, styles.typeChipText, { color: STATUS_TONES[statusChip.tone]?.fg ?? C.textMuted }]} numberOfLines={1}>
                {statusChip.text}
              </Text>
            </View>
          )}
          <View style={[styles.chip, { backgroundColor: payPill.bg }]}>
            <MaterialCommunityIcons name={payPill.icon} size={15} color={payPill.fg} />
            <Text style={[styles.chipText, styles.payText, { color: payPill.fg }]} numberOfLines={1}>{payPill.text}</Text>
          </View>
        </View>
      </TouchableOpacity>

      {isOpen && (
        <View style={styles.body}>
          {showTimeline && <OrderTimeline item={item} t={t} />}
          {!!item.comment && (
            <View style={styles.comment}>
              <MaterialCommunityIcons name="comment-alert-outline" size={20} color={C.amberText} />
              <Text style={styles.commentText}>
                <Text style={styles.commentLabel}>{`${dictionary["orders.comment"] || "Comment"}: `}</Text>
                {item.comment}
              </Text>
            </View>
          )}

          <View style={styles.facts}>
            {!!name && <Fact icon="account-outline" text={name} strong />}
            {!name && !isQr && <Fact icon="account-outline" text={t("orders.guest", "Guest")} />}
            {!!phone && (
              <Fact
                icon="phone-outline"
                text={phone}
                link
                onPress={() => Linking.openURL(`tel:${phone.replace(/[^0-9+]/g, "")}`).catch(() => {})}
              />
            )}
            {!isQr && !isTakeaway && !!item.address && <Fact icon="map-marker-outline" text={String(item.address)} />}
            {!!scheduledAt && (
              <Fact
                icon="calendar-clock"
                text={t("orders.scheduledFor", "Scheduled for {time}", { time: `${item.delivery_scheduled}`.slice(0, 16) })}
                tone="amber"
              />
            )}
          </View>

          <OrdersDetail orderId={item.id} orderData={orderData || []} isLoading={detailsLoading} />

          <View style={styles.priceBox}>
            {prices.map((row) => (
              <View key={row.label}>
                <View style={styles.priceRow}>
                  <Text style={[styles.priceLabel, row.tone === "green" && styles.green]}>{row.label}</Text>
                  <Text style={[styles.priceValue, row.tone === "green" && styles.green]}>{row.value}</Text>
                </View>
                {(row.sub || []).map((sub) => (
                  <View key={`${row.label}-${sub.label}`} style={styles.priceSubRow}>
                    <Text style={styles.priceSub}>{sub.label}</Text>
                    <Text style={styles.priceSub}>{sub.value}</Text>
                  </View>
                ))}
              </View>
            ))}
            <View style={styles.priceDivider} />
            <View style={styles.priceRow}>
              <Text style={styles.totalLabel}>{t("orders.totalShort", "Total")}</Text>
              <Text style={styles.totalValue}>{total !== null ? `${total}${unit}` : "—"}</Text>
            </View>
          </View>

          {/* Plain link only where the in-card tracking panel doesn't cover it (logs, non-https links). */}
          {!!trackLink && !(liveTracking && orderTrackingState(item, trackLink)) && (
            <TouchableOpacity
              style={styles.track}
              onPress={() => Linking.openURL(String(trackLink)).catch(() => {})}
              accessibilityRole="link"
            >
              <View style={[styles.factIcon, styles.trackIcon]}>
                <MaterialCommunityIcons name="map-marker-path" size={18} color={C.linkBlue} />
              </View>
              <Text style={styles.trackText}>{t("orders.trackCourier", "Track the courier")}</Text>
              <MaterialCommunityIcons name="open-in-new" size={16} color={C.linkBlue} />
            </TouchableOpacity>
          )}
          {liveTracking && <OrderTrackingPanel item={item} trackLink={trackLink} />}

          {children}
        </View>
      )}
    </View>
  );
}

// Reports: when the order came in and when it reached its final status.
// The backend keeps no per-status history, so the final time is the order's
// last change (updated_at); a later edit to the order moves it.
const FINAL_STATUSES = {
  2: { key: "filter.prepared", fallback: "Prepared", dot: "#1d8047", text: C.text },
  "-1": { key: "filter.cancelled", fallback: "Cancelled", dot: "#c62828", text: C.redText },
  1: { key: "filter.accepted", fallback: "Accepted", dot: "#0f766e", text: C.text },
};
const dayClock = (date) =>
  `${String(date.getDate()).padStart(2, "0")}.${String(date.getMonth() + 1).padStart(2, "0")} · ${clockOf(date)}`;

function formatDuration(minutes, t) {
  if (minutes < 60) return t("orders.durationMin", "{min} min", { min: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return t("orders.durationHourMin", "{h} h {min} min", { h: hours, min: minutes % 60 });
  }
  return t("orders.durationDayHour", "{d} d {h} h", { d: Math.floor(hours / 24), h: hours % 24 });
}

function OrderTimeline({ item, t }) {
  const received = parseOrderDate(item.created_at);
  if (!received) return null;
  const final = FINAL_STATUSES[String(Number(item.status))] || null;
  const finishedAt = final ? parseOrderDate(item.updated_at) : null;
  const showFinal = !!finishedAt && finishedAt.getTime() >= received.getTime();
  const minutes = showFinal ? Math.round((finishedAt.getTime() - received.getTime()) / 60000) : null;

  return (
    <View style={styles.timeline}>
      <Text style={styles.timelineTitle}>{t("orders.timelineTitle", "Order timeline").toUpperCase()}</Text>
      <View style={styles.timelineRow}>
        <View style={[styles.timelineDot, { backgroundColor: "#8a9099" }]} />
        <Text style={styles.timelineLabel}>{t("orders.timelineReceived", "Received")}</Text>
        <Text style={styles.timelineTime}>{dayClock(received)}</Text>
      </View>
      {showFinal && (
        <View style={styles.timelineRow}>
          <View style={[styles.timelineDot, { backgroundColor: final.dot }]} />
          <Text style={[styles.timelineLabel, { color: final.text }]}>{t(final.key, final.fallback)}</Text>
          <Text style={styles.timelineTime}>{dayClock(finishedAt)}</Text>
        </View>
      )}
      {showFinal && (
        <View style={styles.timelineTotal}>
          <MaterialCommunityIcons name="clock-outline" size={16} color={C.textMuted} />
          <Text style={styles.timelineTotalLabel}>{t("orders.timelineTotal", "Total time")}</Text>
          <Text style={[styles.timelineTotalValue, Number(item.status) === -1 && { color: C.redText }]}>
            {formatDuration(minutes, t)}
          </Text>
        </View>
      )}
    </View>
  );
}

function Fact({ icon, text, strong = false, link = false, tone, onPress }) {
  const color = link ? C.linkBlue : tone === "amber" ? C.amberText : C.text;
  const iconColor = link ? C.linkBlue : tone === "amber" ? C.amberText : C.textMuted;
  const iconBg = link ? C.chipBg : tone === "amber" ? C.amberBg : C.dividerSoft;
  const content = (
    <>
      <View style={[styles.factIcon, { backgroundColor: iconBg }]}>
        <MaterialCommunityIcons name={icon} size={17} color={iconColor} />
      </View>
      <Text style={[styles.factText, { color }, (strong || link || tone) && styles.factStrong]}>{text}</Text>
    </>
  );
  return onPress ? (
    <TouchableOpacity style={styles.fact} onPress={onPress} accessibilityRole="link">{content}</TouchableOpacity>
  ) : (
    <View style={styles.fact}>{content}</View>
  );
}

const styles = StyleSheet.create({
  timeline: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#f7f8fa",
    gap: 10,
  },
  timelineTitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
    letterSpacing: 0.4,
    color: C.textMuted,
  },
  timelineRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  timelineDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  timelineLabel: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
    color: C.text,
  },
  timelineTime: {
    fontSize: 14,
    lineHeight: 20,
    color: C.text,
  },
  timelineTotal: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: C.divider,
  },
  timelineTotalLabel: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: C.textMuted,
  },
  timelineTotalValue: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    color: C.greenText,
  },
  cardHighlighted: {
    borderWidth: 3,
    borderColor: "#1d8047",
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.cardBorder,
    overflow: "hidden",
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    marginVertical: 6,
  },
  header: {
    paddingTop: 14,
    paddingBottom: 12,
    paddingLeft: 16,
    paddingRight: 12,
    gap: 8,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  orderNo: {
    fontSize: 20,
    fontWeight: "700",
    color: "#000",
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 26,
    paddingVertical: 3,
    paddingHorizontal: 9,
    borderRadius: 13,
    flexShrink: 1,
    maxWidth: "100%",
  },
  chipText: {
    flexShrink: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
  },
  // The order type must always be readable in full: it never shrinks.
  typeChip: {
    minHeight: 28,
    paddingHorizontal: 10,
    borderRadius: 14,
    gap: 6,
    flexShrink: 0,
  },
  typeChipText: {
    flexShrink: 0,
    fontWeight: "600",
  },
  payText: {
    fontWeight: "600",
  },
  headerRowWrap: {
    flexWrap: "wrap",
    rowGap: 6,
  },
  factIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  trackIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: C.chipBg,
  },
  spacer: {
    flex: 1,
  },
  total: {
    fontSize: 18,
    fontWeight: "700",
    color: "#000",
  },
  body: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 14,
  },
  comment: {
    flexDirection: "row",
    gap: 8,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.amberBorder,
    backgroundColor: C.amberBg,
  },
  commentText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 19,
    color: C.amberText,
  },
  commentLabel: {
    fontWeight: "700",
  },
  facts: {
    gap: 8,
  },
  fact: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 30,
  },
  factText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 19,
  },
  factStrong: {
    fontWeight: "500",
  },
  priceBox: {
    gap: 6,
    padding: 12,
    borderRadius: 10,
    backgroundColor: C.screen,
  },
  priceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  priceLabel: {
    fontSize: 14,
    color: C.text,
  },
  priceValue: {
    fontSize: 14,
    color: C.text,
  },
  priceSubRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingLeft: 10,
    marginTop: 2,
  },
  priceSub: {
    fontSize: 12,
    color: C.textMuted,
  },
  green: {
    color: C.greenText,
  },
  priceDivider: {
    height: 1,
    backgroundColor: C.barOff,
    marginVertical: 2,
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: "700",
    color: "#000",
  },
  totalValue: {
    fontSize: 16,
    fontWeight: "700",
    color: "#000",
  },
  track: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  trackText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "500",
    color: C.linkBlue,
  },
});
