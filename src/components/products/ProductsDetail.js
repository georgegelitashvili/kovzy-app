import React, { useState, useEffect, useContext, useCallback, useMemo, useRef } from "react";
import { StyleSheet, View, Pressable, TextInput, useWindowDimensions } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { Text, Button, Switch, Snackbar } from "react-native-paper";
import { FlatGrid } from "react-native-super-grid";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { AuthContext } from "../../context/AuthProvider";
import Loader from "../generate/loader";
import { LanguageContext } from "../Language";
import axiosInstance from "../../apiConfig/apiRequests";
import ErrorDisplay from "../generate/ErrorDisplay";
import useErrorHandler from "../../hooks/useErrorHandler";
import { productColors as C, statusStyle, translate, formatPrice, ProductThumb } from "./productsUi";
import useListBottomPadding from "../../utils/useListBottomPadding";

const isRequired = (group) => group?.mandatory === true || Number(group?.mandatory) === 1;

const groupStatus = (packs) => {
  const off = packs.filter((pack) => !pack.enabled).length;
  if (off === 0) return { key: "available", off };
  if (off === packs.length) return { key: "disabled", off };
  return { key: "partial", off };
};

// customizablePackActivity flips the pack. It answers { success: true } when it
// created the exclusion (the pack is now off) and { data: … } when it removed
// it (the pack is now on).
const enabledFromResponse = (response) => {
  const body = response?.data;
  if (body?.success === true) return false;
  if (body && Object.prototype.hasOwnProperty.call(body, "data")) return true;
  return null;
};

export default function ProductsDetail({ route }) {
  const { id, name: productName, price: productPrice } = route.params;
  const { domain, branchid, branchEnabled } = useContext(AuthContext);
  const { dictionary, userLanguage } = useContext(LanguageContext);
  const listBottom = useListBottomPadding();
  const { width } = useWindowDimensions();
  const t = useCallback((key, fallback, vars) => translate(dictionary, key, fallback, vars), [dictionary]);

  const [groups, setGroups] = useState([]);
  const [collapsed, setCollapsed] = useState([]);
  const [query, setQuery] = useState("");
  const [isConnected, setIsConnected] = useState(true);
  const [loading, setLoading] = useState(true);
  const [pendingPackId, setPendingPackId] = useState(null);
  const [snack, setSnack] = useState(null);
  const pendingRef = useRef(false);
  const groupsRef = useRef([]);
  groupsRef.current = groups;
  const { error, setError, setApiError, clearError } = useErrorHandler();

  const locked = !branchEnabled;
  const columns = width >= 600 ? 2 : 1;
  const gridSpacing = 12;
  const itemDimension = Math.floor((width - gridSpacing * (columns + 1)) / columns);

  useEffect(() => {
    const removeSubscription = NetInfo.addEventListener((state) => {
      setIsConnected(state.isConnected);
    });

    return () => { removeSubscription() };
  }, []);

  const fetchData = useCallback(async ({ silent = false } = {}) => {
    if (!domain || !branchid) return;

    clearError();
    if (!silent) setLoading(true);

    try {
      const response = await axiosInstance.post(
        `https://${domain}/api/v1/admin/getCustomizablePack`,
        {
          branch_id: branchid,
          pid: id,
          lang: userLanguage,
        }
      );

      setGroups(response.data?.customizable ?? []);
    } catch (error) {
      console.error('Error fetching customizable packs:', error);
      setGroups([]);

      if (error.type && error.message) {
        // A formatted API error from the interceptor
        setApiError(error);
      } else if (error.response?.status === 404) {
        // No customizables for this product: shown as the empty state
      } else if (error.response?.status === 401) {
        setError('UNAUTHORIZED');
      } else if (error.response?.status === 403) {
        setError('FORBIDDEN');
      } else if (error.response?.status >= 500) {
        setError('SERVER_ERROR');
      } else if (error.code === 'NETWORK_ERROR' || error.message?.includes('Network Error')) {
        setError('NETWORK_ERROR');
      } else {
        setError('SERVER_ERROR');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [domain, branchid, id, userLanguage, clearError, setApiError, setError]);

  useEffect(() => {
    if (isConnected && domain && branchid) {
      fetchData();
    }
  }, [isConnected, domain, branchid, userLanguage, id, fetchData]);

  const setPackEnabled = useCallback((groupId, packId, enabled) => {
    setGroups((prev) => prev.map((group) => group.id !== groupId ? group : {
      ...group,
      packs: (group.packs ?? []).map((pack) => (pack.id === packId ? { ...pack, enabled } : pack)),
    }));
  }, []);

  const postToggle = useCallback(async (groupId, packId) => {
    const response = await axiosInstance.post(
      `https://${domain}/api/v1/admin/customizablePackActivity`,
      {
        product_id: id,
        customizable_id: groupId,
        customizablePackid: packId,
        branch_id: branchid,
      }
    );
    return enabledFromResponse(response);
  }, [domain, id, branchid]);

  // One pack: the switch moves right away, the server's answer is applied, and
  // a failure puts it back.
  const togglePackRef = useRef(null);
  const togglePack = useCallback(async (group, pack, { isUndo = false } = {}) => {
    if (!domain || !branchid || locked || pendingRef.current) return;

    const before = !!pack.enabled;
    pendingRef.current = true;
    setPendingPackId(pack.id);
    setPackEnabled(group.id, pack.id, !before);

    try {
      const enabledNow = await postToggle(group.id, pack.id);
      if (enabledNow !== null) {
        setPackEnabled(group.id, pack.id, enabledNow);
      }
      const isOn = enabledNow !== null ? enabledNow : !before;
      setSnack({
        text: isOn
          ? t("prod.turnedOnName", "{name} turned on", { name: pack.name })
          : t("prod.turnedOffName", "{name} turned off", { name: pack.name }),
        undo: isUndo ? null : () => togglePackRef.current?.(group, { ...pack, enabled: !before }, { isUndo: true }),
      });
    } catch (error) {
      console.error('Error toggling pack:', error);
      setPackEnabled(group.id, pack.id, before);
      setSnack({ text: t("prod.saveFailed", "Couldn’t save. Check the connection and try again."), error: true });
    } finally {
      pendingRef.current = false;
      setPendingPackId(null);
    }
  }, [domain, branchid, locked, postToggle, setPackEnabled, t]);
  togglePackRef.current = togglePack;

  // Whole group: only packs not already in the wanted state are flipped (the
  // API only toggles). Undo flips the same packs back.
  const setGroupEnabled = useCallback(async (group, enabled, { isUndo = false } = {}) => {
    if (!domain || !branchid || locked || pendingRef.current) return;

    const current = groupsRef.current.find((g) => g.id === group.id) ?? group;
    const toChange = (current.packs ?? []).filter((pack) => !!pack.enabled !== enabled);
    if (toChange.length === 0) return;

    pendingRef.current = true;
    setPendingPackId(`group-${group.id}`);
    toChange.forEach((pack) => setPackEnabled(group.id, pack.id, enabled));

    try {
      for (const pack of toChange) {
        await postToggle(group.id, pack.id);
      }
      setSnack({
        text: enabled
          ? t("prod.groupAllOn", "{name}: all options on", { name: group.name })
          : t("prod.groupAllOff", "{name}: all options off", { name: group.name }),
        undo: isUndo ? null : async () => {
          if (pendingRef.current) return;
          pendingRef.current = true;
          toChange.forEach((pack) => setPackEnabled(group.id, pack.id, !enabled));
          try {
            for (const pack of toChange) {
              await postToggle(group.id, pack.id);
            }
          } catch (error) {
            await fetchData({ silent: true });
            setSnack({ text: t("prod.saveFailed", "Couldn’t save. Check the connection and try again."), error: true });
          } finally {
            pendingRef.current = false;
          }
        },
      });
    } catch (error) {
      console.error('Error updating customizable group:', error);
      // Some packs may have changed before the failure: reload the real state.
      await fetchData({ silent: true });
      setSnack({ text: t("prod.saveFailed", "Couldn’t save. Check the connection and try again."), error: true });
    } finally {
      pendingRef.current = false;
      setPendingPackId(null);
    }
  }, [domain, branchid, locked, postToggle, setPackEnabled, fetchData, t]);

  const toggleCollapsed = useCallback((groupId) => {
    setCollapsed((prev) => prev.includes(groupId) ? prev.filter((x) => x !== groupId) : [...prev, groupId]);
  }, []);

  const anyExpanded = groups.some((group) => !collapsed.includes(group.id));
  const toggleAllCollapsed = useCallback(() => {
    setCollapsed(anyExpanded ? groups.map((group) => group.id) : []);
  }, [anyExpanded, groups]);

  const searching = query.trim() !== "";
  const visibleGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((group) => ({
        ...group,
        packs: (group.packs ?? []).filter((pack) => String(pack.name ?? "").toLowerCase().includes(q)),
      }))
      .filter((group) => group.packs.length > 0);
  }, [groups, query]);

  const renderGroup = useCallback(({ item: group }) => {
    // Status and the required warning describe the whole group, not the search result.
    const fullGroup = groups.find((g) => g.id === group.id) ?? group;
    const allPacks = fullGroup.packs ?? [];
    const status = groupStatus(allPacks);
    const pill = statusStyle(status.key);
    const pillText = status.key === "available"
      ? t("prod.allAvailable", "All available")
      : status.key === "disabled"
        ? t("prod.allDisabled", "All disabled")
        : t("prod.someDisabled", "{off} of {count} disabled", { off: status.off, count: allPacks.length });
    const required = isRequired(fullGroup);
    const open = searching || !collapsed.includes(group.id);
    const groupBusy = pendingPackId === `group-${group.id}`;
    const blocked = required && allPacks.length > 0 && status.key === "disabled";

    return (
      <View style={[styles.card, blocked && styles.cardBlocked]}>
        <Pressable
          style={({ pressed }) => [styles.groupHeader, pressed && styles.pressed]}
          onPress={() => toggleCollapsed(group.id)}
          disabled={searching}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
        >
          <View style={styles.groupTitleRow}>
            <Text style={styles.groupName} numberOfLines={2}>{group.name}</Text>
            {required && (
              <View style={styles.requiredTag}>
                <Text style={styles.requiredText}>{t("prod.mandatory", "Mandatory").toUpperCase()}</Text>
              </View>
            )}
            <View style={[styles.pill, { backgroundColor: pill.bg }]}>
              <Text style={[styles.pillText, { color: pill.fg }]} numberOfLines={1}>{pillText}</Text>
            </View>
            <MaterialCommunityIcons name={open ? "chevron-up" : "chevron-down"} size={22} color={C.textMuted} />
          </View>
          {allPacks.length > 0 && (
            <View style={styles.bars} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              {allPacks.map((pack) => (
                <View key={pack.id} style={[styles.bar, { backgroundColor: pack.enabled ? C.green : C.barOff }]} />
              ))}
            </View>
          )}
        </Pressable>

        {open && (
          <View style={styles.packList}>
            {blocked && (
              <View style={styles.warning} accessibilityRole="alert">
                <MaterialCommunityIcons name="alert-outline" size={18} color={C.amberText} />
                <Text style={styles.warningText}>
                  {t("prod.requiredWarning", "Customers can’t order this product until at least one option here is on.")}
                </Text>
              </View>
            )}

            {(group.packs ?? []).map((pack) => {
              const pending = pendingPackId === pack.id;
              const extra = Number(pack.price_modifier) > 0 ? formatPrice(pack.price_modifier) : null;
              return (
                <View key={pack.id} style={styles.packRow}>
                  <View style={styles.packLabelBlock}>
                    <Text style={[styles.packName, !pack.enabled && styles.packNameOff]}>{pack.name}</Text>
                    {pending ? (
                      <Text style={styles.subText}>{t("prod.saving", "Saving…")}</Text>
                    ) : extra !== null && (
                      <Text style={styles.subText}>+{extra}</Text>
                    )}
                  </View>
                  {!pack.enabled && <Text style={styles.offLabel}>{t("prod.off", "Off")}</Text>}
                  <Switch
                    value={!!pack.enabled}
                    color={C.green}
                    disabled={locked || pendingPackId !== null}
                    onValueChange={() => togglePack(group, pack)}
                    accessibilityLabel={`${group.name}: ${pack.name}`}
                  />
                </View>
              );
            })}

            <View style={styles.groupActions}>
              <Button
                mode="outlined"
                disabled={locked || pendingPackId !== null}
                loading={groupBusy}
                textColor={C.greenText}
                buttonColor={C.greenBg}
                style={[styles.groupActionButton, { borderColor: C.greenBorder }]}
                contentStyle={styles.groupActionContent}
                onPress={() => setGroupEnabled(fullGroup, true)}
              >
                {t("prod.turnAllOn", "Turn all on")}
              </Button>
              <Button
                mode="outlined"
                disabled={locked || pendingPackId !== null}
                textColor={C.textMuted}
                style={[styles.groupActionButton, { borderColor: C.border }]}
                contentStyle={styles.groupActionContent}
                onPress={() => setGroupEnabled(fullGroup, false)}
              >
                {t("prod.turnAllOff", "Turn all off")}
              </Button>
            </View>
          </View>
        )}
      </View>
    );
  }, [groups, collapsed, searching, pendingPackId, locked, t, toggleCollapsed, togglePack, setGroupEnabled]);

  if (loading) {
    return <Loader />;
  }

  const offCount = groups.reduce(
    (sum, group) => sum + (group.packs ?? []).filter((pack) => !pack.enabled).length,
    0
  );
  const price = formatPrice(productPrice);
  const summary = [
    price,
    groups.length > 0 ? t("prod.groupsCount", "{count} option groups", { count: groups.length }) : null,
    offCount > 0 ? t("prod.offCount", "{count} off", { count: offCount }) : null,
  ].filter(Boolean).join(" · ");

  return (
    <View style={styles.container}>
      <ErrorDisplay
        error={error}
        onDismiss={clearError}
        style={styles.errorDisplay}
      />

      {locked && (
        <View style={styles.closedBanner} accessibilityRole="alert">
          <MaterialCommunityIcons name="lock-outline" size={18} color={C.amberText} />
          <Text style={styles.closedBannerText}>
            {t("prod.branchClosed", "Branch is closed — changes are disabled")}
          </Text>
        </View>
      )}

      <View style={styles.header}>
        <View style={styles.summary}>
          <ProductThumb id={id} size={48} />
          <View style={styles.summaryText}>
            {!!productName && <Text style={styles.productName} numberOfLines={2}>{productName}</Text>}
            {!!summary && <Text style={styles.summaryMeta}>{summary}</Text>}
          </View>
        </View>

        {groups.length > 0 && (
          <View style={styles.toolbar}>
            <View style={styles.searchField}>
              <MaterialCommunityIcons name="magnify" size={20} color={C.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder={t("prod.searchIngredients", "Search ingredients")}
                placeholderTextColor={C.textMuted}
                value={query}
                onChangeText={setQuery}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                accessibilityLabel={t("prod.searchIngredients", "Search ingredients")}
              />
              {!!query && (
                <Pressable
                  style={styles.clearSearch}
                  onPress={() => setQuery("")}
                  accessibilityRole="button"
                  accessibilityLabel={t("prod.clearSearch", "Clear search")}
                >
                  <MaterialCommunityIcons name="close-circle" size={18} color={C.grey} />
                </Pressable>
              )}
            </View>
            {!searching && (
              <Button compact mode="text" textColor={C.darkBlue} labelStyle={styles.textButtonLabel} onPress={toggleAllCollapsed}>
                {anyExpanded ? t("prod.collapseAll", "Collapse all") : t("prod.expandAll", "Expand all")}
              </Button>
            )}
          </View>
        )}
      </View>

      <FlatGrid
        key={`grid-${columns}`}
        itemDimension={itemDimension}
        spacing={gridSpacing}
        maxItemsPerRow={columns}
        data={visibleGroups}
        renderItem={renderGroup}
        keyExtractor={(item) => item.id.toString()}
        extraData={[groups, collapsed, pendingPackId, locked, query]}
        contentContainerStyle={{ paddingBottom: 56 + listBottom }}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <MaterialCommunityIcons name="text-search" size={48} color={C.grey} />
            <Text style={styles.emptyTitle}>
              {searching
                ? t("prod.noOptionsMatch", "No options match")
                : t("prod.noIngredients", "This product has no ingredients")}
            </Text>
            {searching && (
              <Button mode="outlined" textColor={C.linkBlue} style={styles.emptyButton} onPress={() => setQuery("")}>
                {t("prod.clearSearch", "Clear search")}
              </Button>
            )}
          </View>
        }
      />

      <Snackbar
        visible={!!snack}
        onDismiss={() => setSnack(null)}
        duration={4000}
        style={[styles.snackbar, snack?.error && styles.snackbarError]}
        action={snack?.undo ? {
          label: t("prod.undo", "Undo"),
          textColor: C.snackAction,
          onPress: () => snack.undo(),
        } : undefined}
      >
        {snack?.text}
      </Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.screen,
  },
  errorDisplay: {
    zIndex: 1000,
    width: '92%',
    alignSelf: 'center',
  },
  closedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: C.amberBg,
  },
  closedBannerText: {
    flex: 1,
    color: C.amberText,
    fontSize: 13,
    fontWeight: "500",
  },
  header: {
    backgroundColor: C.card,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.cardBorder,
  },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: 14,
    backgroundColor: "#f7f8fa",
  },
  summaryText: {
    flex: 1,
    gap: 2,
  },
  productName: {
    fontSize: 16,
    fontWeight: "600",
    color: C.text,
  },
  summaryMeta: {
    fontSize: 13,
    color: C.textMuted,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  searchField: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 44,
    paddingLeft: 12,
    borderRadius: 12,
    backgroundColor: C.searchBg,
  },
  searchInput: {
    flex: 1,
    height: 44,
    fontSize: 15,
    color: C.text,
    paddingVertical: 0,
  },
  clearSearch: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  textButtonLabel: {
    fontSize: 14,
    fontWeight: "700",
  },
  card: {
    backgroundColor: C.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.cardBorder,
    overflow: "hidden",
  },
  cardBlocked: {
    borderColor: C.amberBorder,
  },
  groupHeader: {
    gap: 10,
    paddingTop: 14,
    paddingBottom: 12,
    paddingHorizontal: 14,
  },
  groupTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  groupName: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: "600",
    color: C.text,
  },
  requiredTag: {
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    backgroundColor: C.chipBg,
  },
  requiredText: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
    color: C.darkBlue,
  },
  pill: {
    marginLeft: "auto",
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 1,
  },
  pillText: {
    fontSize: 12,
    fontWeight: "600",
  },
  bars: {
    flexDirection: "row",
    gap: 3,
  },
  bar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  pressed: {
    opacity: 0.7,
  },
  warning: {
    flexDirection: "row",
    gap: 10,
    marginHorizontal: 14,
    marginTop: 12,
    marginBottom: 4,
    padding: 10,
    borderRadius: 12,
    backgroundColor: C.amberBg,
  },
  warningText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: C.amberText,
  },
  packList: {
    borderTopWidth: 1,
    borderTopColor: C.dividerSoft,
  },
  packRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 52,
    paddingLeft: 14,
    paddingRight: 6,
    borderBottomWidth: 1,
    borderBottomColor: C.screen,
  },
  packLabelBlock: {
    flex: 1,
    gap: 2,
  },
  packName: {
    fontSize: 15,
    fontWeight: "500",
    color: C.text,
  },
  packNameOff: {
    color: C.textMuted,
  },
  subText: {
    fontSize: 13,
    color: C.textMuted,
  },
  offLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: C.redText,
  },
  groupActions: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 12,
  },
  groupActionButton: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
  },
  groupActionContent: {
    height: 44,
  },
  emptyState: {
    alignItems: "center",
    gap: 12,
    marginTop: 48,
    paddingHorizontal: 32,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: C.text,
    textAlign: "center",
  },
  emptyButton: {
    borderColor: C.linkBlue,
  },
  snackbar: {
    backgroundColor: C.snackBg,
  },
  snackbarError: {
    backgroundColor: C.redText,
  },
});
