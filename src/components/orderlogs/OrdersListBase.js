import React, { useState, useEffect, useCallback, useContext, useRef, useMemo } from "react";
import {
  StyleSheet,
  Dimensions,
  View,
  TouchableOpacity,
  ActivityIndicator,
  Linking,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Text, Divider, Card } from "react-native-paper";
import { FlatGrid } from "react-native-super-grid";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import SimpleLineIcons from "@expo/vector-icons/SimpleLineIcons";

import { AuthContext } from "../../context/AuthProvider";
// Suppress NETWORK_ERROR toast in this component
import { LanguageContext } from "../Language";
import axiosInstance from "../../apiConfig/apiRequests";
import OrdersDetail from "../OrdersDetail";
import OrderCardFrame, { orderStatusChip } from "../orders/OrderCardFrame";
import OrdersFilters from "./OrdersFilters";
import { useOrderDetails } from "../../hooks/useOrderDetails";
import useListBottomPadding from "../../utils/useListBottomPadding";

const getColumnsByScreenSize = (screenWidth) => {
  if (screenWidth < 600) return 1; // Mobile phones
  if (screenWidth < 960) return 2; // Tablets
  return 3; // Larger screens
};

const getCardSize = (width, columns) => width / columns - (columns > 1 ? 15 : 30);

// Orders per request, for the first page and for each scroll page.
const PAGE_SIZE = 10;
// Coming back to a tab within this time shows what is loaded instead of
// fetching again; pull the list down to refresh it now.
const REFRESH_AFTER_MS = 60000;
const keyExtractor = (item) => String(item.id);

const pad2 = (n) => String(n).padStart(2, '0');
// The filter passes the picked calendar day as "YYYY-MM-DD"; use it as is.
const localDate = (value) => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const date = new Date(value);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
};

const buildRequestFilters = (appliedFilters, orderType, branchid) => {
  const requestFilters = {
    status: { exact: appliedFilters.orderStatus },
    type: { exact: orderType.toString() },
    branchid: { exact: String(branchid) },
  };

  if (appliedFilters.startDate) {
    const startDate = appliedFilters.startDate;
    const endDate = appliedFilters.endDate || appliedFilters.startDate;

    // Whole local days. The backend stores created_at in shop time
    // (Asia/Tbilisi); converting to UTC shifted the range by 4 hours and cut
    // off each day's evening orders.
    requestFilters.created_at = {
      min: `${localDate(startDate)} 00:00:00`,
      max: `${localDate(endDate)} 23:59:59`,
    };
  }
  return requestFilters;
};

const OrdersListBase = ({ orderType }) => {
  const [filters, setFilters] = useState({
    orderType: "all",
    orderStatus: "2",
    dateRangeEnd: "",
    dateRangeStart: "",
  });
  const { domain, branchid, user } = useContext(AuthContext);
  const [orders, setOrders] = useState([]);
  const [fees, setFees] = useState([]);
  const [currency, setCurrency] = useState("");

  const {
    fetchBatchOrderDetails,
    pruneOrderDetails,
    getOrderDetails,
    isOrderLoading
  } = useOrderDetails();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);

  const [width, setWidth] = useState(Dimensions.get('window').width);
  const [numColumns, setNumColumns] = useState(getColumnsByScreenSize(width));
  const [cardSize, setCardSize] = useState(getCardSize(width, numColumns));

  const { dictionary, languageId } = useContext(LanguageContext);
  const listBottom = useListBottomPadding();

  const logsUrl = domain ? `https://${domain}/api/v1/admin/getOrderLogs` : null;

  // `isOpen` holds the collapsed cards (cards start expanded).
  const [isOpen, setOpenState] = useState([]);
  const toggleContent = useCallback((value) => {
    setOpenState(prev => (prev.includes(value) ? prev.filter((i) => i !== value) : [...prev, value]));
  }, []);

  const ordersRef = useRef(orders);
  ordersRef.current = orders;
  const loadingMoreRef = useRef(false);
  const hasMoreRef = useRef(true);
  hasMoreRef.current = hasMore;
  // Each first-page load gets an id; a response for an older one (filters or
  // language changed meanwhile) is dropped.
  const requestIdRef = useRef(0);
  // What the current list was loaded for, and when.
  const loadedRef = useRef({ key: null, at: 0 });

  const queryKey = JSON.stringify([logsUrl, branchid, languageId, orderType, filters]);

  /**
   * Loads one page. The list shows as soon as it arrives; each card loads its
   * cart on its own (it has its own spinner), so the screen never waits for
   * all carts.
   */
  const fetchPage = useCallback(async ({ reset }) => {
    if (!user || !logsUrl || !branchid) return;

    const requestId = reset ? ++requestIdRef.current : requestIdRef.current;
    const page = reset ? 0 : Math.ceil(ordersRef.current.length / PAGE_SIZE);

    try {
      const resp = await axiosInstance.post(logsUrl, {
        Languageid: languageId,
        Pagination: { limit: PAGE_SIZE, page },
        Filters: buildRequestFilters(filters, orderType, branchid),
      });
      if (requestId !== requestIdRef.current) return;

      const body = resp.data?.data;
      const newData = Array.isArray(body) ? body : (body?.data || []);
      const merged = reset ? newData : [...ordersRef.current, ...newData];
      const uniqueData = Array.from(new Map(merged.map(order => [order.id, order])).values());

      setOrders(uniqueData);
      setHasMore(newData.length === PAGE_SIZE);
      setFees(resp.data?.fees ?? body?.fees ?? []);
      setCurrency(resp.data?.currency ?? body?.currency ?? "");
      if (reset) {
        loadedRef.current = { key: queryKey, at: Date.now() };
        pruneOrderDetails(uniqueData.map(order => order.id));
      }

      // Not awaited: carts fill in card by card.
      const newIds = newData.map(order => order.id);
      if (newIds.length > 0) {
        fetchBatchOrderDetails(newIds, false, false);
      }
    } catch (error) {
      if (__DEV__) {
        console.log('[OrdersListBase] Failed to load order logs:', error?.type || error?.message);
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [user, logsUrl, branchid, languageId, filters, orderType, queryKey, fetchBatchOrderDetails, pruneOrderDetails]);

  // Load when the tab is shown: right away if the filters, language or branch
  // changed, otherwise only if the list is older than REFRESH_AFTER_MS.
  useFocusEffect(
    useCallback(() => {
      const { key, at } = loadedRef.current;
      const changed = key !== queryKey;
      if (!changed && Date.now() - at < REFRESH_AFTER_MS) return undefined;

      if (changed) {
        setLoading(true);
        setOrders([]);
        setOpenState([]);
        setHasMore(true);
        // Carts are cached per order (useOrderDetails drops them itself when
        // the language changes), so a filter change doesn't reload them.
      }
      fetchPage({ reset: true });
      return undefined;
    }, [queryKey, fetchPage])
  );

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    fetchPage({ reset: true });
  }, [fetchPage]);

  // New filters load through the focus effect above; applying the same
  // filters again just refreshes.
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const handleApplyFilters = useCallback((newFilters) => {
    if (JSON.stringify(newFilters) === JSON.stringify(filtersRef.current)) {
      handleRefresh();
      return;
    }
    setFilters(newFilters);
  }, [handleRefresh]);

  // Update layout on dimension change
  useEffect(() => {
    const updateLayout = () => {
      const newWidth = Dimensions.get('window').width;
      const columns = getColumnsByScreenSize(newWidth);
      setWidth(newWidth);
      setNumColumns(columns);
      setCardSize(getCardSize(newWidth, columns));
    };

    const subscription = Dimensions.addEventListener('change', updateLayout);
    return () => subscription?.remove();
  }, []);

  const handleEndReached = useCallback(async () => {
    if (loading || loadingMoreRef.current || !hasMoreRef.current || ordersRef.current.length === 0) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      await fetchPage({ reset: false });
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [loading, fetchPage]);

  // A plain render function: a component declared in here would be a new type
  // on every render and remount every card each time a cart arrived.
  // Final and in-between statuses as a coloured chip. (The old card called
  // everything that was not "prepared" cancelled.)
  const renderOrderCard = ({ item, orderDetailsData, isOrderDetailsLoading }) => {
    const additionalFees = parseFloat(item.service_fee) / 100;
    const feeData = JSON.parse(item.fees_details || '{}');
    const feesDetails = fees?.reduce((acc, fee) => {
      const feeId = fee['id'];
      if (feeData[feeId]) {
        acc.push(`${fee['value']} : ${parseFloat(feeData[feeId])}`);
      }
      return acc;
    }, []);
    // Prevent flicker: only show loader if details are not loaded AND batch is still loading
    const detailsLoaded = orderDetailsData && orderDetailsData.length > 0;
    const showLoader = !detailsLoaded && isOrderDetailsLoading;

    return (
      <View style={{
        width: width / numColumns - (numColumns > 1 ? 15 : 30),
        marginHorizontal: 5
      }}>
        <OrderCardFrame
          item={item}
          currency={currency}
          fees={fees}
          kind={orderType === 1 ? "qr" : "online"}
          isOpen={!isOpen.includes(item.id)}
          onToggle={toggleContent}
          waitAlert={false}
          timeMode="date"
          showTimeline
          statusChip={orderStatusChip(item.status, dictionary)}
          orderData={orderDetailsData || []}
          detailsLoading={showLoader}
        />
      </View>
    );
  };

  const renderItem = useCallback(({ item }) => {
    const orderIdStr = String(item.id);
    return renderOrderCard({
      item,
      orderDetailsData: getOrderDetails(orderIdStr),
      isOrderDetailsLoading: isOrderLoading(orderIdStr),
    });
    // renderOrderCard reads the values listed here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toggleContent, isOpen, dictionary, currency, fees, getOrderDetails, isOrderLoading, width, numColumns]);

  if (loading && orders.length === 0) {
    return (
      <View style={{ flex: 1, width: "100%" }}>
        <View style={{ padding: 10 }}>
          <OrdersFilters onApplyFilters={handleApplyFilters} filters={filters} />
        </View>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#0000ff" />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, width: "100%" }}>

      <View style={{ padding: 10 }}>
        <OrdersFilters onApplyFilters={handleApplyFilters} filters={filters} />
      </View>

      <View style={{ flex: 1, width: "100%" }}>
        <FlatGrid
          key={`flat-grid-${numColumns}`}
          adjustGridToStyles={true}
          itemDimension={cardSize}
          spacing={10}
          data={orders}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          itemContainerStyle={{ justifyContent: 'space-between' }}
          style={{ flex: 1, width: "100%" }}
          contentContainerStyle={{ paddingBottom: listBottom }}
          onEndReached={handleEndReached}
          onEndReachedThreshold={0.5}
          refreshing={refreshing}
          onRefresh={handleRefresh}
          ListEmptyComponent={
            <View style={styles.centered}>
              <Text style={styles.emptyText}>{dictionary["orders.noOrders"] || "No orders"}</Text>
            </View>
          }
          ListFooterComponent={
            loadingMore ? <ActivityIndicator size="large" color="#0000ff" style={styles.footerLoader} /> : null
          }
          removeClippedSubviews={true}
          initialNumToRender={6}
          windowSize={11}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    paddingVertical: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 15,
    color: '#666',
  },
  footerLoader: {
    marginVertical: 16,
  },
  container: {
    flex: 1,
    justifyContent: "flex-start",
  },
  filtersContainer: {
    padding: 1,
  },
  card: {
    margin: 10,
    borderRadius: 10,
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.3,
    shadowRadius: 4.65,
    elevation: 8,
  },
  head: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  header: {
    paddingVertical: 10,
  },
  takeAway: {
    paddingVertical: 20,
    fontSize: 15,
  },
  leftIcon: {
    marginRight: 3,
    fontSize: 32,
  },
  rightIcon: {
    marginRight: 15,
    fontSize: 25,
  },
  title: {
    paddingVertical: 10,
    lineHeight: 24,
    fontSize: 14,
    flexWrap: 'wrap',
  },
  feeDetailsContainer: {
    paddingLeft: 10,
    marginBottom: 15
  },
  feeDetailText: {
    fontSize: 15,
  },
  toggleFiltersButton: {
    backgroundColor: "#3498db",
    padding: 10,
    borderRadius: 5,
    alignItems: "center",
    margin: 10,
  },
  toggleFiltersButtonText: {
    color: "white",
    fontSize: 16,
  },
});

export const OrdersListQr = () => <OrdersListBase orderType={1} />;
export const OrdersListOnline = () => <OrdersListBase orderType={0} />;
