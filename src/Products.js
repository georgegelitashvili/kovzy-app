import React, { useState, useEffect, useContext, useCallback, useMemo, memo, useRef } from "react";
import {
  StyleSheet,
  View,
  ScrollView,
  Pressable,
  TextInput,
  RefreshControl,
  useWindowDimensions,
  ActivityIndicator,
} from "react-native";
import NetInfo from "@react-native-community/netinfo";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Text, Button, Switch, Snackbar } from "react-native-paper";
import { FlatGrid } from "react-native-super-grid";
import { AuthContext } from "./context/AuthProvider";
import Loader from "./components/generate/loader";
import { LanguageContext } from "./components/Language";
import axiosInstance from "./apiConfig/apiRequests";
import useErrorDisplay from "./hooks/useErrorDisplay";
import ProductsBulkActivityModal from "./components/modal/ProductsBulkActivityModal";
import {
  productColors as C,
  statusStyle,
  translate,
  formatPrice,
  ProductThumb,
  ChannelChip,
} from "./components/products/productsUi";
import useListBottomPadding from "./utils/useListBottomPadding";
import { appAlert } from "./utils/appAlert";

const normalizeProductsPayload = (response) => {
  const payload = response?.data?.data ?? response?.data ?? {};
  const category = payload.category ?? [];
  const excluded = payload.excluded ?? [];
  const productsSource = payload.products;

  if (Array.isArray(productsSource)) {
    return {
      category,
      excluded,
      productList: productsSource,
      total: productsSource.length,
      perPage: productsSource.length || 1,
    };
  }

  if (Array.isArray(productsSource?.data)) {
    return {
      category,
      excluded,
      productList: productsSource.data,
      total: productsSource.total ?? productsSource.data.length,
      perPage: productsSource.per_page ?? (productsSource.data.length || 1),
    };
  }

  return { category, excluded, productList: [], total: 0, perPage: 1 };
};

// null / "" = all channels. "0" is legacy from API casting disabled_by to int.
const isAllChannelsExcluded = (disabledBy) =>
  disabledBy === "" || disabledBy === null || disabledBy === "0" || disabledBy === 0;

// `value` is the API's disabled_by: "qr-menu" or "online". "" (all channels)
// is the card's main switch.
const CHANNELS = [
  { value: "qr-menu", labelKey: "prod.chipQr", fallback: "QR menu" },
  { value: "online", labelKey: "prod.chipOnline", fallback: "Online" },
];

const STATUS_FILTERS = [
  { id: "all", labelKey: "prod.all", fallback: "All" },
  { id: "available", labelKey: "prod.statusAvailable", fallback: "Available" },
  { id: "hidden", labelKey: "prod.hidden", fallback: "Hidden" },
  { id: "off", labelKey: "prod.off", fallback: "Off" },
];

const matchesChannel = (entry, productId, value) =>
  entry.productid === productId &&
  (value === "" ? isAllChannelsExcluded(entry.disabled_by) : entry.disabled_by === value);

const isExcludedFor = (excluded, productId, value) =>
  excluded.some((entry) => matchesChannel(entry, productId, value));

// Returns `excluded` with the product excluded (or not) for one channel.
const withExclusion = (excluded, productId, value, exclude) => {
  const rest = excluded.filter((entry) => !matchesChannel(entry, productId, value));
  return exclude ? [...rest, { productid: productId, disabled_by: value === "" ? null : value }] : rest;
};

const productStatus = (excluded, productId) => {
  const all = isExcludedFor(excluded, productId, "");
  const qr = isExcludedFor(excluded, productId, "qr-menu");
  const online = isExcludedFor(excluded, productId, "online");
  if (all || (qr && online)) return "disabled";
  if (qr) return "hiddenQr";
  if (online) return "hiddenOnline";
  return "available";
};

// Status tab a product belongs to.
const statusGroup = (status) =>
  status === "disabled" ? "off" : status === "available" ? "available" : "hidden";

// Only regular products (type 0) have ingredients; the API answers 404 for the rest.
// Older backends don't send `type`: keep the link for them.
const hasIngredients = (item) => item.type === undefined || item.type === null || Number(item.type) === 0;

const ProductCard = memo(({
  item,
  status,
  availability,
  pendingValue,
  selected,
  selectionMode,
  locked,
  onToggleChannel,
  onToggleSelect,
  onNavigate,
  t,
}) => {
  const pill = statusStyle(status === "available" ? "available" : status === "disabled" ? "disabled" : "partial");
  const pillText = status === "hiddenQr"
    ? t("prod.hiddenOnQr", "Hidden on QR menu")
    : status === "hiddenOnline"
      ? t("prod.hiddenOnline", "Hidden online")
      : status === "disabled"
        ? t("prod.off", "Off")
        : t("prod.statusAvailable", "Available");
  const price = formatPrice(item.price);
  const off = status === "disabled";
  const productOn = availability[""];

  return (
    <Pressable
      style={[styles.card, selected && styles.cardSelected]}
      onPress={selectionMode ? () => onToggleSelect(item.id) : undefined}
      onLongPress={locked ? undefined : () => onToggleSelect(item.id)}
      accessibilityRole={selectionMode ? "checkbox" : undefined}
      accessibilityState={selectionMode ? { checked: selected } : undefined}
      accessibilityHint={selectionMode || locked ? undefined : t("prod.longPressHint", "Long press to select several")}
    >
      <View style={styles.cardRow}>
        {selectionMode && (
          <View style={[styles.checkCircle, selected && styles.checkCircleOn]}>
            {selected && <MaterialCommunityIcons name="check" size={16} color="#fff" />}
          </View>
        )}
        <ProductThumb id={item.id} size={selectionMode ? 48 : 56} muted={off} />
        <View style={styles.cardInfo}>
          <Text style={[styles.productName, off && styles.textOff]} numberOfLines={2}>
            {item.name}
          </Text>
          <View style={styles.metaRow}>
            {price !== null && <Text style={[styles.price, off && styles.textOff]}>{price}</Text>}
            <View style={[styles.pill, { backgroundColor: pill.bg }]}>
              <Text style={[styles.pillText, { color: pill.fg }]} numberOfLines={1}>{pillText}</Text>
            </View>
            {pendingValue === "" && <Text style={styles.savingText}>{t("prod.saving", "Saving…")}</Text>}
          </View>
        </View>
        {!selectionMode && (
          <Switch
            value={productOn}
            color={C.green}
            disabled={locked || pendingValue !== null}
            onValueChange={() => onToggleChannel(item, "")}
            accessibilityLabel={`${t("prod.statusAvailable", "Available")}, ${item.name}`}
          />
        )}
      </View>

      {!selectionMode && (
        <View style={styles.cardFooter}>
          <View style={styles.channelRow}>
          {CHANNELS.map((channel) => {
            const label = t(channel.labelKey, channel.fallback);
            return (
              <ChannelChip
                key={channel.value}
                label={label}
                on={availability[channel.value]}
                disabled={locked || !productOn || (pendingValue !== null && pendingValue !== channel.value)}
                pending={pendingValue === channel.value}
                onPress={() => onToggleChannel(item, channel.value)}
                accessibilityLabel={`${label}, ${item.name}`}
              />
            );
          })}
          </View>
          {hasIngredients(item) && (
            <Pressable
              style={({ pressed }) => [styles.ingredientsButton, pressed && styles.pressed]}
              onPress={() => onNavigate(item)}
              accessibilityRole="link"
              accessibilityLabel={`${t("prod.ingredients", "Ingredients")}, ${item.name}`}
            >
              <MaterialCommunityIcons name="format-list-bulleted" size={18} color={C.linkBlue} />
              <Text style={styles.linkText} numberOfLines={1}>{t("prod.ingredients", "Ingredients")}</Text>
              <MaterialCommunityIcons name="chevron-right" size={20} color={C.linkBlue} />
            </Pressable>
          )}
        </View>
      )}
    </Pressable>
  );
});

export default function Products({ navigation }) {
  const { width } = useWindowDimensions();
  const { domain, branchid, user, branchEnabled } = useContext(AuthContext);
  const { dictionary, userLanguage } = useContext(LanguageContext);
  const listBottom = useListBottomPadding();
  const { errorDisplay, setApiError, clearError } = useErrorDisplay({ showInline: true });
  const t = useCallback((key, fallback, vars) => translate(dictionary, key, fallback, vars), [dictionary]);

  const [products, setProducts] = useState([]);
  const [category, setCategory] = useState([]);
  const [excluded, setExcluded] = useState([]);
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [allLoaded, setAllLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isConnected, setIsConnected] = useState(true);
  const [selectMode, setSelectMode] = useState(false);
  const [checkedItems, setCheckedItems] = useState([]);
  const [searchText, setSearchText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [bulkModalVisible, setBulkModalVisible] = useState(false);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [pendingKey, setPendingKey] = useState(null);
  const [snack, setSnack] = useState(null);
  const fetchRequestIdRef = useRef(0);
  const searchQueryRef = useRef("");
  searchQueryRef.current = searchQuery;
  const productsRef = useRef([]);
  productsRef.current = products;
  const excludedRef = useRef([]);
  excludedRef.current = excluded;
  const pendingRef = useRef(null);
  const pageRef = useRef(1);
  const hasMoreRef = useRef(true);
  const inFlightRef = useRef(false);
  const listReadyRef = useRef(false);
  const hasLoadedRef = useRef(false);
  const branchEnabledRef = useRef(branchEnabled);
  branchEnabledRef.current = branchEnabled;

  const locked = !branchEnabled;
  const columns = width >= 960 ? 3 : width >= 600 ? 2 : 1;
  const gridSpacing = 12;
  const itemDimension = Math.floor((width - gridSpacing * (columns + 1)) / columns);

  // Commit the typed text after a short pause. A closed branch must not
  // start a product search request.
  useEffect(() => {
    const handle = setTimeout(() => {
      if (!branchEnabledRef.current) return;
      const next = searchText.trim();
      if (searchQueryRef.current === next) return;
      searchQueryRef.current = next;
      setSearchQuery(next);
    }, 300);

    return () => clearTimeout(handle);
  }, [searchText]);

  const fetchData = useCallback(async (pageOverride = 1, { append = false } = {}) => {
    if (append && (inFlightRef.current || !hasMoreRef.current || !listReadyRef.current)) {
      return;
    }

    const requestId = ++fetchRequestIdRef.current;
    inFlightRef.current = true;
    const requestPage = pageOverride;

    if (!append) {
      listReadyRef.current = false;
      hasMoreRef.current = true;
    }

    if (!user || !domain || !branchid) {
      if (requestId === fetchRequestIdRef.current) {
        inFlightRef.current = false;
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
      return;
    }

    try {
      clearError();
      const response = await axiosInstance.post(
        `https://${domain}/api/v1/admin/getProducts`,
        {
          lang: userLanguage,
          page: requestPage,
          categoryids: selectedCategories.length > 0 ? selectedCategories : null,
          branchid: Number(branchid),
          like: searchQueryRef.current || null,
        }
      );

      // A newer request (or unmount) superseded this one.
      if (requestId !== fetchRequestIdRef.current) {
        return;
      }

      const {
        category: nextCategory,
        excluded: newExcluded,
        productList,
        total,
        perPage,
      } = normalizeProductsPayload(response);

      setCategory(nextCategory);
      setExcluded(newExcluded);

      const existing = append ? productsRef.current : [];
      const seen = new Set(existing.map((item) => item.id));
      const fresh = productList.filter((item) => !seen.has(item.id));
      const nextProducts = append ? [...existing, ...fresh] : productList;
      const pageSize = Number(perPage) || productList.length || 1;
      const totalCount = Number(total) || 0;
      // A full page only means more data when the loaded count is still under
      // the API total. Once that total is reached, stop.
      const more = fresh.length > 0
        && nextProducts.length < totalCount
        && productList.length >= pageSize;

      productsRef.current = nextProducts;
      pageRef.current = requestPage;
      hasMoreRef.current = more;
      listReadyRef.current = true;
      hasLoadedRef.current = true;
      setProducts(nextProducts);
      setAllLoaded(!more);

      if (__DEV__) {
        console.log(`[Products] Page ${requestPage}: ${nextProducts.length}/${totalCount} product(s) for branch ${branchid}`);
      }
    } catch (error) {
      if (requestId !== fetchRequestIdRef.current) {
        return;
      }
      console.error('Error fetching products:', error);
      if (!append) {
        productsRef.current = [];
        setProducts([]);
        setExcluded([]);
        setAllLoaded(false);
        hasMoreRef.current = false;
        listReadyRef.current = false;
      }
      setApiError(error);
    } finally {
      if (requestId === fetchRequestIdRef.current) {
        inFlightRef.current = false;
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, [user, domain, branchid, userLanguage, selectedCategories, clearError, setApiError]);

  const loadMoreProducts = useCallback(() => {
    if (inFlightRef.current || !hasMoreRef.current || !listReadyRef.current) return;
    setLoadingMore(true);
    fetchData(pageRef.current + 1, { append: true });
  }, [fetchData]);

  useEffect(() => {
    return () => {
      // Invalidate in-flight fetches on unmount.
      fetchRequestIdRef.current += 1;
    };
  }, []);

  useEffect(() => {
    const removeSubscription = NetInfo.addEventListener((state) => {
      setIsConnected(state.isConnected);
    });

    return () => { removeSubscription() };
  }, []);

  useEffect(() => {
    if (!user || !domain || !branchid || !isConnected) {
      setLoading(false);
      return;
    }

    // Only the first load replaces the screen with the loader. Later reloads
    // (search, filters, language) keep the search field mounted so typing is
    // not interrupted, and show the pull-to-refresh spinner instead.
    if (hasLoadedRef.current) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    fetchData(1);
  }, [isConnected, userLanguage, selectedCategories, branchid, searchQuery, fetchData, user, domain]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      if (!user || !domain || !branchid) return;
      setRefreshing(true);
      fetchData(1);
    });

    return unsubscribe;
  }, [navigation, fetchData, user, domain, branchid]);

  // Status tabs filter on the device, so a tab other than "All" needs every
  // page. Load the next one each time the previous one arrives.
  useEffect(() => {
    if (statusFilter === "all" || loading || refreshing) return;
    if (!hasMoreRef.current || inFlightRef.current || !listReadyRef.current) return;
    loadMoreProducts();
  }, [statusFilter, products, loading, refreshing, loadMoreProducts]);

  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setCheckedItems([]);
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData(1);
    exitSelectMode();
  }, [fetchData, exitSelectMode]);

  // Drop a search and selection from the previous branch so they cannot apply to the new one.
  useEffect(() => {
    setSearchText("");
    setSearchQuery("");
    setSelectMode(false);
    setCheckedItems([]);
  }, [branchid]);

  const toggleCategory = useCallback((categoryId) => {
    if (!branchEnabled) return;
    setSelectedCategories((prev) => (
      prev.includes(categoryId) ? prev.filter((id) => id !== categoryId) : [...prev, categoryId]
    ));
  }, [branchEnabled]);

  const clearCategories = useCallback(() => {
    if (!branchEnabled) return;
    setSelectedCategories([]);
  }, [branchEnabled]);

  const handleClearAllFilters = useCallback(() => {
    setSearchText("");
    setSearchQuery("");
    setSelectedCategories([]);
    setStatusFilter("all");
  }, []);

  const channelLabel = useCallback((value) => {
    const channel = CHANNELS.find((c) => c.value === value);
    return channel ? t(channel.labelKey, channel.fallback) : "";
  }, [t]);

  // productActivity flips the exclusion and answers { [id]: availableNow }.
  // The switch moves right away; the server's answer is then applied, and a
  // failure puts the switch back.
  const toggleChannelRef = useRef(null);
  const toggleChannel = useCallback(async (item, value, { isUndo = false } = {}) => {
    if (!domain || !branchid || !branchEnabled || pendingRef.current) return;

    const key = `${item.id}:${value}`;
    const wasExcluded = isExcludedFor(excludedRef.current, item.id, value);
    pendingRef.current = key;
    setPendingKey(key);
    setExcluded((prev) => withExclusion(prev, item.id, value, !wasExcluded));

    try {
      const response = await axiosInstance.post(
        `https://${domain}/api/v1/admin/productActivity`,
        { pid: item.id, branchid: branchid, disabled_by: value }
      );
      const responseData = response?.data?.data ?? response?.data;
      const availableNow = responseData?.[item.id];
      if (typeof availableNow === "boolean") {
        setExcluded((prev) => withExclusion(prev, item.id, value, !availableNow));
      }
      const isOn = typeof availableNow === "boolean" ? availableNow : wasExcluded;
      const text = value === ""
        ? (isOn
          ? t("prod.turnedOnName", "{name} turned on", { name: item.name })
          : t("prod.turnedOffName", "{name} turned off", { name: item.name }))
        : (isOn
          ? t("prod.shownOn", "{name} shown on {channel}", { name: item.name, channel: channelLabel(value) })
          : t("prod.hiddenOn", "{name} hidden on {channel}", { name: item.name, channel: channelLabel(value) }));
      setSnack({
        text,
        undo: isUndo ? null : () => toggleChannelRef.current?.(item, value, { isUndo: true }),
      });
    } catch (error) {
      console.error('Error updating product activity:', error);
      setExcluded((prev) => withExclusion(prev, item.id, value, wasExcluded));
      setSnack({ text: t("prod.saveFailed", "Couldn’t save. Check the connection and try again."), error: true });
    } finally {
      pendingRef.current = null;
      setPendingKey(null);
    }
  }, [domain, branchid, branchEnabled, t, channelLabel]);
  toggleChannelRef.current = toggleChannel;

  const isProductExcludedForChannel = useCallback((productId, disabledBy) => {
    return isExcludedFor(excluded, productId, disabledBy);
  }, [excluded]);

  // Long press on a card enters selection mode with that card selected; in
  // selection mode a tap selects or unselects.
  const handleToggleSelect = useCallback((id) => {
    if (!branchEnabled) return;

    setSelectMode(true);
    setCheckedItems((prevState) => {
      if (prevState.includes(id)) {
        return prevState.filter((item) => item !== id);
      }
      return [...prevState, id];
    });
  }, [branchEnabled]);

  const openBulkActivityModal = useCallback(() => {
    if (!branchEnabled) return;

    if (checkedItems.length === 0) {
      appAlert(
        dictionary["general.alerts"] || "Alert",
        dictionary["prod.noProductsSelected"] || "Select products first", undefined, { kind: "error" }
      );
      return;
    }

    setBulkModalVisible(true);
  }, [branchEnabled, checkedItems.length, dictionary]);

  const applyBulkActivity = useCallback(async (channels, action = "toggle") => {
    if (!domain || !branchid || !branchEnabled || channels.length === 0) return;

    const count = checkedItems.length;
    setBulkLoading(true);
    try {
      for (const disabledBy of channels) {
        let productIds = checkedItems;

        if (action === "disable") {
          productIds = checkedItems.filter(
            (productId) => !isProductExcludedForChannel(productId, disabledBy)
          );
        } else if (action === "enable") {
          productIds = checkedItems.filter((productId) =>
            isProductExcludedForChannel(productId, disabledBy)
          );
        }

        if (productIds.length === 0) continue;

        await axiosInstance.post(
          `https://${domain}/api/v1/admin/productActivity`,
          {
            pid: productIds,
            branchid: branchid,
            disabled_by: disabledBy,
          }
        );
      }

      setBulkModalVisible(false);
      await onRefresh();
      setSnack({ text: t("prod.updatedCount", "Updated {count} products", { count }) });
    } catch (error) {
      console.error("Error updating bulk product activity:", error);
      // Refresh so the UI matches what succeeded. onRefresh leaves selection
      // mode, so close the sheet first.
      setBulkModalVisible(false);
      await onRefresh();
      appAlert(
        dictionary["general.alerts"] || "Alert",
        dictionary["errors.generic"] || "Something went wrong. Please try again.", undefined, { kind: "error" }
      );
    } finally {
      setBulkLoading(false);
    }
  }, [
    domain,
    branchid,
    branchEnabled,
    checkedItems,
    isProductExcludedForChannel,
    onRefresh,
    dictionary,
    t,
  ]);

  const handleNavigate = useCallback((item) => {
    navigation.navigate('ProductsDetail', { id: item.id, name: item.name, price: item.price });
  }, [navigation]);

  const statuses = useMemo(() => {
    const map = new Map();
    products.forEach((item) => map.set(item.id, productStatus(excluded, item.id)));
    return map;
  }, [products, excluded]);

  const counts = useMemo(() => {
    const result = { all: products.length, available: 0, hidden: 0, off: 0 };
    statuses.forEach((status) => { result[statusGroup(status)] += 1; });
    return result;
  }, [products.length, statuses]);

  const visibleProducts = useMemo(() => (
    statusFilter === "all"
      ? products
      : products.filter((item) => statusGroup(statuses.get(item.id)) === statusFilter)
  ), [products, statuses, statusFilter]);

  const handleSelectAll = useCallback(() => {
    if (!branchEnabled) return;
    setCheckedItems(visibleProducts.map((item) => item.id));
  }, [branchEnabled, visibleProducts]);

  const selectedNames = useMemo(() => (
    checkedItems
      .map((id) => products.find((item) => item.id === id)?.name)
      .filter(Boolean)
  ), [checkedItems, products]);

  const renderItem = useCallback(({ item }) => {
    const pendingValue = pendingKey && pendingKey.startsWith(`${item.id}:`)
      ? pendingKey.slice(String(item.id).length + 1)
      : null;
    return (
      <ProductCard
        item={item}
        status={statuses.get(item.id) ?? "available"}
        availability={{
          "": !isExcludedFor(excluded, item.id, ""),
          "qr-menu": !isExcludedFor(excluded, item.id, "qr-menu"),
          online: !isExcludedFor(excluded, item.id, "online"),
        }}
        pendingValue={pendingValue}
        selected={checkedItems.includes(item.id)}
        selectionMode={selectMode}
        locked={locked}
        onToggleChannel={toggleChannel}
        onToggleSelect={handleToggleSelect}
        onNavigate={handleNavigate}
        t={t}
      />
    );
  }, [excluded, statuses, checkedItems, selectMode, pendingKey, locked, toggleChannel, handleToggleSelect, handleNavigate, t]);

  const hasActiveFilters = searchQuery !== "" || selectedCategories.length > 0;
  const loadingRest = statusFilter !== "all" && !allLoaded;

  if (loading) {
    return <Loader />;
  }

  const emptyComponent = refreshing || loadingRest ? null : products.length > 0 ? (
    <View style={styles.emptyState}>
      <MaterialCommunityIcons name="text-search" size={48} color={C.grey} />
      <Text style={styles.emptyTitle}>{t("prod.noProductsHere", "No products here")}</Text>
      <Button mode="outlined" textColor={C.linkBlue} style={styles.emptyButton} onPress={() => setStatusFilter("all")}>
        {t("prod.showAll", "Show all")}
      </Button>
    </View>
  ) : (
    <View style={styles.emptyState}>
      <MaterialCommunityIcons name="text-search" size={48} color={C.grey} />
      <Text style={styles.emptyTitle}>
        {hasActiveFilters
          ? t("prod.noProductsMatch", "No products match")
          : t("prod.noProducts", "No products yet")}
      </Text>
      {hasActiveFilters && (
        <Button mode="outlined" textColor={C.linkBlue} style={styles.emptyButton} onPress={handleClearAllFilters}>
          {t("prod.clearFilters", "Clear filters")}
        </Button>
      )}
    </View>
  );

  return (
    <View style={styles.screen}>
      {errorDisplay}

      {locked && (
        <View style={styles.closedBanner} accessibilityRole="alert">
          <MaterialCommunityIcons name="lock-outline" size={18} color={C.amberText} />
          <Text style={styles.closedBannerText}>
            {t("prod.branchClosed", "Branch is closed — changes are disabled")}
          </Text>
        </View>
      )}

      {selectMode ? (
        <View style={styles.selectionHeader}>
          <Pressable
            style={styles.iconButton}
            onPress={exitSelectMode}
            accessibilityRole="button"
            accessibilityLabel={t("prod.clearSelection", "Clear selection")}
          >
            <MaterialCommunityIcons name="close" size={22} color={C.text} />
          </Pressable>
          <Text style={styles.selectionTitle} numberOfLines={1}>
            {t("prod.selectedShort", "{count} selected", { count: checkedItems.length })}
          </Text>
          <Button compact mode="text" textColor={C.darkBlue} labelStyle={styles.textButtonLabel} onPress={handleSelectAll}>
            {t("prod.selectAllChannels", "Select all")}
          </Button>
        </View>
      ) : (
        <View style={styles.header}>
          <View style={styles.searchRow}>
            <View style={styles.searchField}>
              <MaterialCommunityIcons name="magnify" size={20} color={C.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder={t("prod.searchProducts", "Search products")}
                placeholderTextColor={C.textMuted}
                value={searchText}
                onChangeText={setSearchText}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!locked}
                returnKeyType="search"
                accessibilityLabel={t("prod.searchProducts", "Search products")}
              />
              {!!searchText && (
                <Pressable
                  style={styles.clearSearch}
                  onPress={() => setSearchText("")}
                  accessibilityRole="button"
                  accessibilityLabel={t("prod.clearSearch", "Clear search")}
                >
                  <MaterialCommunityIcons name="close-circle" size={18} color={C.grey} />
                </Pressable>
              )}
            </View>
            <Pressable
              style={({ pressed }) => [styles.iconButton, styles.selectButton, pressed && styles.pressed]}
              onPress={() => setSelectMode(true)}
              disabled={locked}
              accessibilityRole="button"
              accessibilityLabel={t("prod.selectProducts", "Select products")}
            >
              <MaterialCommunityIcons name="checkbox-multiple-marked-outline" size={22} color={locked ? C.grey : C.darkBlue} />
            </Pressable>
          </View>

          {category.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoryRow}
              keyboardShouldPersistTaps="handled"
            >
              {[{ id: null, name: t("prod.all", "All") }, ...category].map((item) => {
                const active = item.id === null
                  ? selectedCategories.length === 0
                  : selectedCategories.includes(item.id);
                return (
                  <Pressable
                    key={item.id ?? "all"}
                    onPress={() => (item.id === null ? clearCategories() : toggleCategory(item.id))}
                    disabled={locked}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active, disabled: locked }}
                    style={({ pressed }) => [
                      styles.categoryChip,
                      active && styles.categoryChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.categoryText, active && styles.categoryTextActive]} numberOfLines={1}>
                      {item.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          <View style={styles.segment} accessibilityRole="tablist">
            {STATUS_FILTERS.map((filter) => {
              const active = statusFilter === filter.id;
              return (
                <Pressable
                  key={filter.id}
                  onPress={() => setStatusFilter(filter.id)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={[styles.segmentItem, active && styles.segmentItemActive]}
                >
                  <Text style={[styles.segmentLabel, active && styles.segmentLabelActive]} numberOfLines={1}>
                    {t(filter.labelKey, filter.fallback)}
                  </Text>
                  {allLoaded && (
                    <Text style={[styles.segmentCount, active && styles.segmentCountActive]}>
                      {counts[filter.id]}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      <ProductsBulkActivityModal
        visible={bulkModalVisible}
        selectedCount={checkedItems.length}
        selectedNames={selectedNames}
        loading={bulkLoading}
        onClose={() => !bulkLoading && setBulkModalVisible(false)}
        onApply={applyBulkActivity}
      />

      <FlatGrid
        key={`grid-${columns}`}
        itemDimension={itemDimension}
        spacing={gridSpacing}
        data={visibleProducts}
        maxItemsPerRow={columns}
        renderItem={renderItem}
        style={styles.productList}
        contentContainerStyle={{ paddingBottom: (selectMode ? 80 : 0) + listBottom }}
        keyExtractor={(item) => item.id.toString()}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        extraData={[excluded, checkedItems, selectMode, statusFilter, loadingMore, pendingKey, locked]}
        initialNumToRender={10}
        windowSize={5}
        updateCellsBatchingPeriod={50}
        removeClippedSubviews={true}
        onEndReached={loadMoreProducts}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={emptyComponent}
        ListFooterComponent={
          loadingMore || loadingRest ? (
            <ActivityIndicator style={styles.listFooter} color={C.blue} />
          ) : null
        }
      />

      {selectMode && (
        <View style={[styles.actionBar, { paddingBottom: 16 + listBottom - 24 }]}>
          <Button
            mode="contained"
            buttonColor={C.linkBlue}
            disabled={checkedItems.length === 0 || locked}
            style={styles.actionButton}
            contentStyle={styles.actionButtonContent}
            labelStyle={styles.actionButtonLabel}
            icon={({ color }) => <MaterialCommunityIcons name="toggle-switch-outline" size={22} color={color} />}
            onPress={openBulkActivityModal}
          >
            {t("prod.changeAvailability", "Change availability")}
          </Button>
        </View>
      )}

      <Snackbar
        visible={!!snack}
        onDismiss={() => setSnack(null)}
        duration={4000}
        style={[styles.snackbar, snack?.error && styles.snackbarError]}
        wrapperStyle={{ bottom: selectMode ? 84 + listBottom - 24 : 0 }}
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
  screen: {
    flex: 1,
    backgroundColor: C.screen,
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
    paddingTop: 10,
    paddingBottom: 12,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: C.cardBorder,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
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
  selectButton: {
    borderRadius: 12,
  },
  categoryRow: {
    gap: 8,
    paddingHorizontal: 12,
  },
  categoryChip: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.card,
    justifyContent: "center",
  },
  categoryChipActive: {
    backgroundColor: C.linkBlue,
    borderColor: C.linkBlue,
  },
  categoryText: {
    fontSize: 14,
    fontWeight: "500",
    color: C.text,
  },
  categoryTextActive: {
    color: "#fff",
    fontWeight: "600",
  },
  segment: {
    flexDirection: "row",
    gap: 4,
    padding: 4,
    marginHorizontal: 12,
    borderRadius: 12,
    backgroundColor: C.segmentBg,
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
    backgroundColor: C.card,
    elevation: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 2,
  },
  segmentLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: C.textMuted,
  },
  segmentLabelActive: {
    color: C.text,
  },
  segmentCount: {
    fontSize: 12,
    color: C.textMuted,
  },
  segmentCountActive: {
    color: C.darkBlue,
    fontWeight: "600",
  },
  selectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 60,
    paddingHorizontal: 8,
    backgroundColor: C.chipBg,
    borderBottomWidth: 1,
    borderBottomColor: "#cfe2f5",
  },
  selectionTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    color: C.text,
  },
  textButtonLabel: {
    fontSize: 14,
    fontWeight: "700",
  },
  productList: {
    flex: 1,
  },
  card: {
    backgroundColor: C.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.cardBorder,
    padding: 12,
    gap: 10,
  },
  cardSelected: {
    borderWidth: 2,
    borderColor: C.linkBlue,
    padding: 11,
  },
  cardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  cardInfo: {
    flex: 1,
    gap: 6,
  },
  productName: {
    fontSize: 15,
    fontWeight: "600",
    lineHeight: 20,
    color: C.text,
  },
  textOff: {
    color: C.textMuted,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  price: {
    fontSize: 14,
    fontWeight: "600",
    color: C.text,
  },
  pill: {
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 1,
  },
  pillText: {
    fontSize: 12,
    fontWeight: "600",
  },
  savingText: {
    fontSize: 12,
    color: C.textMuted,
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: C.grey,
    alignItems: "center",
    justifyContent: "center",
  },
  checkCircleOn: {
    backgroundColor: C.linkBlue,
    borderColor: C.linkBlue,
  },
  cardFooter: {
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: C.dividerSoft,
  },
  channelRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  // Full-width outlined button, the same style as "Track the courier" on order cards.
  ingredientsButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.card,
  },
  linkText: {
    flex: 1,
    color: C.linkBlue,
    fontSize: 14,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.7,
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
  listFooter: {
    marginVertical: 16,
  },
  actionBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 16,
    backgroundColor: C.card,
    borderTopWidth: 1,
    borderTopColor: C.cardBorder,
    elevation: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
  },
  actionButton: {
    borderRadius: 14,
  },
  actionButtonContent: {
    height: 52,
  },
  actionButtonLabel: {
    fontSize: 16,
    fontWeight: "700",
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  snackbar: {
    backgroundColor: C.snackBg,
  },
  snackbarError: {
    backgroundColor: C.redText,
  },
});
