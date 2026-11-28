import React, { useState, useContext, useCallback, useEffect, useMemo } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, useWindowDimensions } from "react-native";
import { Calendar, LocaleConfig } from "react-native-calendars";
import AcceptSheet, { AcceptFooter, ACCEPT_GREEN, acceptBodyStyles as body } from "../modal/AcceptSheet";
import { LanguageContext } from "../Language";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { productColors as C } from "../products/productsUi";
import { appAlert } from "../../utils/appAlert";

// Calendar month and weekday names in the app language (from the device's Intl data).
function useCalendarLocale(lang) {
  return useMemo(() => {
    if (!lang) return;
    try {
      const months = Array.from({ length: 12 }, (_, i) => new Date(2024, i, 1));
      const week = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 7 + i)); // Sunday first
      LocaleConfig.locales[lang] = {
        monthNames: months.map((d) => d.toLocaleString(lang, { month: "long" })),
        monthNamesShort: months.map((d) => d.toLocaleString(lang, { month: "short" })),
        dayNames: week.map((d) => d.toLocaleString(lang, { weekday: "long" })),
        dayNamesShort: week.map((d) => d.toLocaleString(lang, { weekday: "short" })),
        today: "",
      };
      LocaleConfig.defaultLocale = lang;
    } catch {
      // keep the calendar's English names
    }
  }, [lang]);
}

const OrdersFilters = ({ onApplyFilters, filters }) => {
  const { dictionary, userLanguage } = useContext(LanguageContext);
  const { width } = useWindowDimensions();
  const isWide = width >= 600;
  useCalendarLocale(userLanguage);
  const t = (key, fallback) => dictionary?.[key] || fallback;
  const [isPreparedSelected, setIsPreparedSelected] = useState(true);
  const [isCancelledSelected, setIsCancelledSelected] = useState(false);
  const [dateRange, setDateRange] = useState({
    startDate: filters.startDate ? new Date(filters.startDate) : null,
    endDate: filters.endDate ? new Date(filters.endDate) : null,
  });
  const [isCalendarVisible, setIsCalendarVisible] = useState(false);
  const [currentMonth, setCurrentMonth] = useState(new Date().toISOString().split("T")[0]); // Default to today

  useEffect(() => {
    applyFilters();
  }, [isPreparedSelected, isCancelledSelected, dateRange]);

  const applyFilters = useCallback(() => {
    if (!onApplyFilters) {
      console.error("onApplyFilters function is not provided");
      return;
    }

    if (dateRange.startDate && dateRange.endDate && dateRange.startDate > dateRange.endDate) {
      appAlert(dictionary["general.alerts"] || "Alert", dictionary["filter.dateRangeError"], undefined, { kind: "error" });
      return;
    }

    let orderStatuses = [];
    if (isPreparedSelected) orderStatuses.push("2");
    if (isCancelledSelected) orderStatuses.push("-1");

    const orderStatus = orderStatuses.length === 2 ? "all" : orderStatuses.join(",");

    // If only one date is selected, use it for both start and end date (single day filter)
    // If two dates are selected, use them as a range
    const newFilters = {
      orderStatus,
      startDate: dateRange.startDate ? dateRange.startDate.toISOString().split("T")[0] : null,
      endDate: dateRange.endDate 
        ? dateRange.endDate.toISOString().split("T")[0] 
        : (dateRange.startDate ? dateRange.startDate.toISOString().split("T")[0] : null),
    };
    onApplyFilters(newFilters);
  }, [onApplyFilters, dateRange, isPreparedSelected, isCancelledSelected, dictionary]);

  const handleDayPress = (day) => {
    const { startDate, endDate } = dateRange;
    const selectedDate = new Date(day.dateString);
    
    // If no date is selected or both dates are selected (complete range), start new selection
    if (!startDate || (startDate && endDate)) {
      setDateRange({ startDate: selectedDate, endDate: null });
    } 
    // If only start date is selected
    else if (startDate && !endDate) {
      // If same date is clicked again, treat it as single date selection
      if (selectedDate.toISOString() === startDate.toISOString()) {
        setDateRange({ startDate: selectedDate, endDate: selectedDate });
      } 
      // If earlier date is selected, make it the new start date
      else if (selectedDate < startDate) {
        setDateRange({ startDate: selectedDate, endDate: startDate });
      } 
      // If later date is selected, make it the end date
      else {
        setDateRange({ ...dateRange, endDate: selectedDate });
      }
    }
  };

  const generateMarkedDates = useMemo(() => {
    const marked = {};
    const { startDate, endDate } = dateRange;
    if (!startDate) return marked;
    const startStr = startDate.toISOString().split("T")[0];
    const endStr = endDate ? endDate.toISOString().split("T")[0] : startStr;
    const edge = { color: ACCEPT_GREEN, textColor: "#fff" };

    if (startStr === endStr) {
      marked[startStr] = { ...edge, startingDay: true, endingDay: true };
      return marked;
    }
    marked[startStr] = { ...edge, startingDay: true };
    marked[endStr] = { ...edge, endingDay: true };
    const current = new Date(startDate);
    current.setUTCDate(current.getUTCDate() + 1);
    while (current < endDate) {
      marked[current.toISOString().split("T")[0]] = { color: "#e6f4ec", textColor: "#1e7a46" };
      current.setUTCDate(current.getUTCDate() + 1);
    }
    return marked;
  }, [dateRange]);

  // Quick ranges. Days are "YYYY-MM-DD" at UTC midnight, like the calendar's.
  const dayOf = (date) => new Date(
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
  );
  const presets = useMemo(() => {
    const now = new Date();
    const today = dayOf(now);
    const shift = (days) => dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
    return [
      { id: "today", label: t("filter.today", "Today"), start: today, end: today },
      { id: "yesterday", label: t("filter.yesterday", "Yesterday"), start: shift(-1), end: shift(-1) },
      { id: "last7", label: t("filter.last7Days", "Last 7 days"), start: shift(-6), end: today },
      { id: "thisMonth", label: t("filter.thisMonth", "This month"), start: dayOf(new Date(now.getFullYear(), now.getMonth(), 1)), end: today },
      {
        id: "lastMonth",
        label: t("filter.lastMonth", "Last month"),
        start: dayOf(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        end: dayOf(new Date(now.getFullYear(), now.getMonth(), 0)),
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dictionary, isCalendarVisible]);
  const sameDay = (a, b) => !!a && !!b && a.toISOString().slice(0, 10) === b.toISOString().slice(0, 10);
  const activePreset = presets.find((p) => sameDay(p.start, dateRange.startDate) && sameDay(p.end, dateRange.endDate || dateRange.startDate));
  const pickPreset = (preset) => {
    setDateRange({ startDate: preset.start, endDate: preset.end });
    setCurrentMonth(preset.start.toISOString().slice(0, 8) + "01");
  };

  const clearDateRange = () => {
    setDateRange({ startDate: null, endDate: null });
  };

  const formatDate = (date) => {
    if (!date) return "";
    return date.toLocaleDateString(userLanguage, { day: "numeric", month: "short", year: "numeric" });
  };

  const dateRangeText = dateRange.startDate 
    ? (dateRange.endDate 
        ? (dateRange.startDate.toISOString() === dateRange.endDate.toISOString()
            ? formatDate(dateRange.startDate)
            : `${formatDate(dateRange.startDate)} - ${formatDate(dateRange.endDate)}`)
        : formatDate(dateRange.startDate))
    : dictionary["filter.selectDateRange"];

  // Status pills: at least one stays on (none on would show nothing useful).
  const togglePrepared = () => {
    if (isPreparedSelected && !isCancelledSelected) return;
    setIsPreparedSelected(!isPreparedSelected);
  };
  const toggleCancelled = () => {
    if (isCancelledSelected && !isPreparedSelected) return;
    setIsCancelledSelected(!isCancelledSelected);
  };

  return (
    <View style={styles.card}>
      <View style={styles.pillRow}>
        <StatusPill
          label={dictionary["filter.prepared"] || "Prepared"}
          selected={isPreparedSelected}
          tone="green"
          onPress={togglePrepared}
        />
        <StatusPill
          label={dictionary["filter.cancelled"] || "Cancelled"}
          selected={isCancelledSelected}
          tone="red"
          onPress={toggleCancelled}
        />
      </View>

      <View style={styles.dateButton}>
        <TouchableOpacity
          style={styles.dateMain}
          onPress={() => setIsCalendarVisible(true)}
          accessibilityRole="button"
          accessibilityLabel={dictionary["filter.selectDateRange"] || "Select date range"}
        >
          <MaterialCommunityIcons name="calendar-range" size={20} color={C.linkBlue} />
          <Text style={[styles.dateText, !dateRange.startDate && styles.datePlaceholder]} numberOfLines={1}>
            {dateRangeText}
          </Text>
        </TouchableOpacity>
        {dateRange.startDate && (
          <TouchableOpacity
            style={styles.dateClear}
            onPress={clearDateRange}
            accessibilityRole="button"
            accessibilityLabel={dictionary["filter.clearDates"] || "Clear dates"}
          >
            <MaterialCommunityIcons name="close" size={20} color={C.textMuted} />
          </TouchableOpacity>
        )}
      </View>


      <AcceptSheet
        visible={isCalendarVisible}
        onClose={() => setIsCalendarVisible(false)}
        title={t("filter.selectDateRange", "Select dates")}
        closeLabel={t("done", "Done")}
      >
        <View style={body.wrapper}>
          <ScrollView style={body.body} contentContainerStyle={[body.bodyContent, isWide && body.bodyContentWide]}>
            <View style={styles.presetRow}>
              {presets.map((preset) => {
                const active = activePreset?.id === preset.id;
                return (
                  <TouchableOpacity
                    key={preset.id}
                    style={[styles.preset, active && styles.presetActive]}
                    onPress={() => pickPreset(preset)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.presetText, active && styles.presetTextActive]}>{preset.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.rangeRow}>
              <View style={styles.rangeBox}>
                <Text style={styles.rangeLabel}>{t("filter.from", "From")}</Text>
                <Text style={styles.rangeValue} numberOfLines={1}>{dateRange.startDate ? formatDate(dateRange.startDate) : "—"}</Text>
              </View>
              <MaterialCommunityIcons name="arrow-right" size={18} color={C.textMuted} />
              <View style={styles.rangeBox}>
                <Text style={styles.rangeLabel}>{t("filter.to", "To")}</Text>
                <Text style={styles.rangeValue} numberOfLines={1}>
                  {dateRange.startDate ? formatDate(dateRange.endDate || dateRange.startDate) : "—"}
                </Text>
              </View>
            </View>
            {!!dateRange.startDate && !dateRange.endDate && (
              <Text style={styles.rangeHint}>{t("filter.pickEndDate", "Tap another day to end the range.")}</Text>
            )}

            <View style={styles.calendarBox}>
              <Calendar
                key={`${currentMonth}-${userLanguage}`}
                current={currentMonth}
                onMonthChange={(month) => setCurrentMonth(`${month.year}-${month.month.toString().padStart(2, "0")}-01`)}
                renderHeader={(date) => (
                  <Text style={styles.calendarHeader}>
                    {new Date(date).toLocaleString(userLanguage, { month: "long", year: "numeric" })}
                  </Text>
                )}
                onDayPress={handleDayPress}
                markedDates={generateMarkedDates}
                markingType="period"
                firstDay={1}
                enableSwipeMonths
                theme={{
                  arrowColor: ACCEPT_GREEN,
                  todayTextColor: ACCEPT_GREEN,
                  textDayFontWeight: "500",
                  textDayHeaderFontWeight: "600",
                  textSectionTitleColor: C.textMuted,
                  dayTextColor: C.text,
                  textDisabledColor: "#b8bcc2",
                  textDayFontSize: 15,
                  textDayHeaderFontSize: 12,
                }}
              />
            </View>
          </ScrollView>
          <AcceptFooter
            onCancel={clearDateRange}
            cancelLabel={t("filter.clearDates", "Clear dates")}
            onAccept={() => setIsCalendarVisible(false)}
            label={t("done", "Done")}
            equalWidth
          />
        </View>
      </AcceptSheet>
    </View>
  );
};

function StatusPill({ label, selected, tone, onPress }) {
  const colors = tone === "red"
    ? { bg: C.redBg, fg: C.redText, border: C.redBorder }
    : { bg: C.greenBg, fg: C.greenText, border: C.greenBorder };
  return (
    <TouchableOpacity
      style={[styles.pill, selected && { backgroundColor: colors.bg, borderColor: colors.border }]}
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
    >
      {selected && <MaterialCommunityIcons name="check" size={18} color={colors.fg} />}
      <Text style={[styles.pillText, selected && { color: colors.fg, fontWeight: "600" }]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}


const styles = StyleSheet.create({
  card: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.cardBorder,
    padding: 14,
    gap: 12,
  },
  pillRow: {
    flexDirection: "row",
    gap: 8,
  },
  pill: {
    flex: 1,
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: "#fff",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 12,
  },
  pillText: {
    fontSize: 14,
    lineHeight: 20,
    color: C.textMuted,
    fontWeight: "500",
  },
  dateButton: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  dateMain: {
    flex: 1,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
  },
  dateText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: C.text,
    fontWeight: "500",
  },
  datePlaceholder: {
    color: C.textMuted,
  },
  dateClear: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  presetRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  preset: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: "#fff",
    justifyContent: "center",
  },
  presetActive: {
    backgroundColor: "#e6f4ec",
    borderColor: "#bfe3cd",
  },
  presetText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500",
    color: C.text,
  },
  presetTextActive: {
    color: "#1e7a46",
    fontWeight: "600",
  },
  rangeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  rangeBox: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: C.screen,
  },
  rangeLabel: {
    fontSize: 12,
    lineHeight: 16,
    color: C.textMuted,
  },
  rangeValue: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "600",
    color: C.text,
  },
  rangeHint: {
    fontSize: 12,
    lineHeight: 16,
    color: C.textMuted,
    marginTop: -8,
  },
  calendarBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.cardBorder,
    overflow: "hidden",
    paddingBottom: 6,
  },
  calendarHeader: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "700",
    color: C.text,
    textTransform: "capitalize",
  },
});

export default React.memo(OrdersFilters);