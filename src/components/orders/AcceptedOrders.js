import React, { useState, useEffect, useCallback, useContext, useRef } from "react";
import {
  StyleSheet,
  Dimensions,
  View,
  TouchableOpacity,
  Linking,
  RefreshControl,
  FlatList
} from "react-native";
import { useIsFocused } from "@react-navigation/native";
import useOrderPolling from "../../hooks/useOrderPolling";
import { Text, Divider, Card } from "react-native-paper";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import SimpleLineIcons from "@expo/vector-icons/SimpleLineIcons";

import { AuthContext } from "../../context/AuthProvider";

import Loader from "../generate/loader";
import { LanguageContext } from "../Language";
import axiosInstance from "../../apiConfig/apiRequests";
import { getOrderTrackLink } from "../../utils/orderActionResponse";
import OrdersDetail from "../OrdersDetail";
import OrdersModal from "../modal/OrdersModal";
import { useOrderDetails } from "../../hooks/useOrderDetails";
import eventEmitter from "../../utils/EventEmitter";
import OrderCardActions from "./OrderCardActions";
import OrderCardFrame, { orderStatusChip } from "./OrderCardFrame";
import useListBottomPadding from "../../utils/useListBottomPadding";
import useRevealOrder from "../../hooks/useRevealOrder";
import useShowAcceptedOrder from "../../hooks/useShowAcceptedOrder";
import { useHideReject } from "../../utils/rejectButtonSetting";
import { ORDER_CLOSED_EVENT } from "../../utils/orderEvents";

// This will be replaced with a dynamic calculation based on screen size
const getColumnsByScreenSize = (screenWidth) => {
  if (screenWidth < 600) return 1; // Mobile phones
  if (screenWidth < 960) return 2; // Tablets
  return 3; // Larger screens
};


const PAGE_SIZE = 12;
const ACCEPTED_POLL_INTERVAL = 20000;
const keyExtractor = (item) => (item && item.id ? item.id.toString() : '');

export const AcceptedOrdersList = () => {
  const { domain, branchid, user } = useContext(AuthContext);
  const [orders, setOrders] = useState([]);
  // App setting: Reject hidden on this device (orders are rejected in the admin panel).
  const rejectRestricted = useHideReject();
  const [fees, setFees] = useState([]);
  const [currency, setCurrency] = useState("");

  // Use the custom hook for order details management
  const {
    loadingDetails,
    fetchBatchOrderDetails,
    fetchOrderDetailsLazy,
    clearOrderDetails,
    getOrderDetails
  } = useOrderDetails();

  const [page, setPage] = useState(0);
  // Bumped after every fetch, so a just-accepted order can be looked for in fresh data.
  const [fetchSeq, setFetchSeq] = useState(0);
  const lastFetchAtRef = useRef(0);
  const [options, setOptions] = useState({
    url_getAcceptedOrders: "",
    url_deliveronStatus: "",
    url_checkOrderStatus: "",
    url_orderPrepared: "",
    url_rejectOrder: "",
  }); // api options
  const [deliveronOptions] = useState({});
  const [isDeliveronOptions, setIsDeliveronOptions] = useState(false);
  const [deliveron, setDeliveron] = useState([]);
  const [visible, setVisible] = useState(false);
  const [itemId, setItemId] = useState(null);
  const [isOpen, setOpenState] = useState([]);
  const [modalType, setModalType] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [width, setWidth] = useState(Dimensions.get('window').width);
  const [numColumns, setNumColumns] = useState(getColumnsByScreenSize(width));

  const { dictionary, languageId } = useContext(LanguageContext);
  const listBottom = useListBottomPadding();

  const increment = () => { setPage(page + 1); setLoading(true) };
  const decrement = () => { setPage(page - 1); setLoading(true) };

  const toggleContent = useCallback((value) => {
    setOpenState(prev => {
      if (prev.includes(value)) {
        return prev.filter((i) => i !== value);
      } else {
        // Lazy load: fetch order details when expanding if not already loaded
        if (!getOrderDetails(value) || getOrderDetails(value).length === 0) {
          fetchOrderDetailsLazy(value);
        }
        return [...prev, value];
      }
    });
  }, [getOrderDetails, fetchOrderDetailsLazy]);

  useEffect(() => {
    const updateLayout = () => {
      const newWidth = Dimensions.get('window').width;
      const columns = getColumnsByScreenSize(newWidth);
      setWidth(newWidth);
      setNumColumns(columns);
    };

    const subscription = Dimensions.addEventListener('change', updateLayout);
    return () => subscription?.remove();
  }, []);

  const apiOptions = useCallback(() => {
    setOptions({
      url_getAcceptedOrders: `https://${domain}/api/v1/admin/getAcceptedOrders`,
      url_deliveronStatus: `https://${domain}/api/v1/admin/deliveronStatus`,
      url_checkOrderStatus: `https://${domain}/api/v1/admin/checkOrderStatus`,
      url_orderPrepared: `https://${domain}/api/v1/admin/orderPrepared`,
      url_rejectOrder: `https://${domain}/api/v1/admin/rejectOrder`,
    });
  }, [domain]);

  const showModal = (type) => {
    setModalType(type);
    setVisible(true);
  };

  const fetchAcceptedOrders = useCallback(async () => {
    const startedAt = Date.now();
    try {
      if (!user || !options.url_getAcceptedOrders) {
        return null;
      }

      const resp = await axiosInstance.post(options.url_getAcceptedOrders, JSON.stringify({
        Pagination: {
          limit: PAGE_SIZE,
          page: page
        },
        Languageid: languageId,
        branchid: branchid,
        type: 0
      }));
      const data = resp.data.data;
      const feesData = resp.data.fees;
      setOrders(data);
      lastFetchAtRef.current = startedAt; // when this data was asked for
      setFetchSeq((n) => n + 1);
      setFees(feesData);
      setCurrency(resp.data.currency);
      
      // Non-blocking background fetch of order details
      if (data && data.length > 0) {
        const orderIds = data.map(order => order.id);
        // Don't wait for order details - fetch in background
        fetchBatchOrderDetails(orderIds, false);
      }
    } catch (error) {
      console.log('Error fetching accepted orders full:', error);
      const statusCode = error?.status || 'Unknown';
      console.log('Status code accepted orders:', statusCode);
      return false; // polling backs off on failure
    } finally {
      setLoading(false);
    }
  }, [user, options.url_getAcceptedOrders, page, languageId, branchid, fetchBatchOrderDetails]);

  const onChangeModalState = useCallback((newState) => {
    setVisible(newState);
    if (!newState) {  // If the modal is closed
      setLoading(false);  // Reset loading state
      setLoadingOptions(false);  // Reset options loading state
      setItemId(null);
      // Only refetch if the modal action might have changed order status
      // For now, we'll keep the current data and let the user manually refresh if needed
    }
  }, []);

  useEffect(() => {
    if (domain && branchid) {
      apiOptions();
    } else if (domain || branchid) {
      setOrders([]);
      // Clear order details cache when switching domains/branches
      clearOrderDetails();
    }
    
    // Listen for forceLogout event to clear all orders and state
    const logoutListener = () => {
      setOrders([]);
      setFees([]);
      setCurrency("");
      setOpenState([]);
      setVisible(false);
      setItemId(null);
      clearOrderDetails();
    };
    const logoutListenerId = eventEmitter.addEventListener('forceLogout', logoutListener);
    return () => {
      eventEmitter.removeEventListener(logoutListenerId);
    };
  }, [domain, branchid, apiOptions, clearOrderDetails]);
  
  // Auto refresh while this tab is on screen: a courier gets assigned, the
  // tracking link appears, orders are finished on another device. Paused on
  // other tabs/screens and in the background; a push refreshes at once.
  const isFocused = useIsFocused();
  const refreshAccepted = useOrderPolling(fetchAcceptedOrders, {
    enabled: isFocused && Boolean(user) && Boolean(options.url_getAcceptedOrders),
    interval: ACCEPTED_POLL_INTERVAL,
  });
  // Another page (or language/branch): load it at once.
  useEffect(() => {
    refreshAccepted();
  }, [page, languageId, branchid, refreshAccepted]);

  // Finished / rejected in a popup: off the list at once, then reload.
  useEffect(() => {
    const id = eventEmitter.addEventListener(ORDER_CLOSED_EVENT, ({ orderId } = {}) => {
      setOrders((prev) => (prev || []).filter((o) => String(o.id) !== String(orderId)));
      refreshAccepted();
    });
    return () => eventEmitter.removeEventListener(id);
  }, [refreshAccepted]);

  useEffect(() => {
    if (itemId) {
      setIsDeliveronOptions(true);
      setLoadingOptions(true);
    }
  }, [itemId]);

  useEffect(() => {
    if (deliveron) {
      setLoadingOptions(false);
    }
  }, [deliveron]);

  useEffect(() => {
    if (isDeliveronOptions) {
      axiosInstance.post(options.url_deliveronStatus).then((resp) => {
        setDeliveron(resp.data.data);
      });
    }
  }, [isDeliveronOptions]);

  // Memoize the order item renderer to prevent unnecessary re-renders
  // A plain render function, not a component declared inside this one: a
  // component created here would be a new type every render and remount
  // every card.
  const renderAcceptedOrder = ({ item }) => {
    // Zapio delivery stores its tracking URL in zapio_delivery_data, Deliveron in deliveron_data.
    const trackLink = [getOrderTrackLink(item)];

    const deliveryPrice = parseFloat(item.delivery_price);
    const additionalFees = parseFloat(item.service_fee) / 100;
    const feeData = JSON.parse(item.fees_details || '{}');
    const feesDetails = fees?.reduce((acc, fee) => {
      const feeId = fee['id'];
      if (feeData[feeId]) {
        acc.push(`${fee['value']} : ${parseFloat(feeData[feeId])}`);
      }
      return acc;
    }, []);

    return (
      <View style={{
        width: width / numColumns - (numColumns > 1 ? 15 : 30),
        marginHorizontal: 5
      }}>
        <OrderCardFrame
          item={item}
          highlighted={highlightIds.includes(item.id)}
          currency={currency}
          fees={fees}
          isOpen={!isOpen.includes(item.id)}
          onToggle={toggleContent}
          statusChip={orderStatusChip(item.status ?? 1, dictionary)}
          waitAlert={false}
          orderData={getOrderDetails(item.id) || []}
          trackLink={trackLink[0]}
          liveTracking
        >
          <OrderCardActions
            rejectRestricted={rejectRestricted}
            acceptLabel={dictionary["orders.finish"] || dictionary["orders.accept"]}
            onAccept={() => {
              setItemId(item.id);
              showModal("status");
            }}
            onReject={() => {
              setItemId(item.id);
              showModal("reject");
            }}
          />
        </OrderCardFrame>
      </View>
    );
  };

  // A page shorter than the page size is the last one.
  const isLastPage = (orders?.length || 0) < PAGE_SIZE;

  // Just accepted (from New/Planned): find the order here, expand and outline it.
  const listRef = useRef(null);
  const ensureOrderOpen = useCallback((id) => {
    // An id in isOpen means the card is collapsed.
    setOpenState((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : prev));
  }, []);
  const { highlightIds, revealOrder, onScrollToIndexFailed } = useRevealOrder({
    listRef,
    orders,
    numColumns,
    ensureOpen: ensureOrderOpen,
  });
  const goToNextPage = useCallback(() => {
    setLoading(true);
    setPage((p) => p + 1);
  }, []);
  useShowAcceptedOrder({
    kind: "online",
    orders,
    fetchSeq,
    lastFetchAt: lastFetchAtRef,
    isLastPage,
    goToNextPage,
    revealOrder,
  });

  return (
    <View style={styles.container}>
      {loadingOptions && <Loader />}
      {(loading || loadingDetails) && <Loader show={loading || loadingDetails} />}
      
      {visible && (
        <OrdersModal
          isVisible={visible}
          onChangeState={onChangeModalState}
          orders={orders}
          hasItemId={itemId}
          deliveron={deliveron}
          deliveronOptions={deliveronOptions}
          type={modalType}
          options={options}
          PendingOrders={false}
          currency={currency}
        />
      )}
      
      <FlatList
        ref={listRef}
        onScrollToIndexFailed={onScrollToIndexFailed}
        key={`flat-list-${numColumns}`}
        numColumns={numColumns}
        data={orders}
        renderItem={renderAcceptedOrder}
        keyExtractor={keyExtractor}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: listBottom }}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={fetchAcceptedOrders} />
        }
        ListFooterComponent={
          <View style={styles.paginationContainer}>
            <TouchableOpacity
              onPress={decrement}
              disabled={page === 0}
            >
              <Text style={[styles.paginationButton, page === 0 && styles.paginationButtonDisabled]}>
                {dictionary["prevPage"]}
              </Text>
            </TouchableOpacity>
            <Text style={styles.paginationText}>{page}</Text>
            <TouchableOpacity
              onPress={increment}
              disabled={isLastPage}
            >
              <Text
                style={[
                  styles.paginationButton,
                  isLastPage && styles.paginationButtonDisabled,
                ]}
              >
                {dictionary["nextPage"]}
              </Text>
            </TouchableOpacity>
          </View>
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "flex-start",
  },
  card: {
    flexWrap: 'nowrap',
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
    paddingVertical: 8,
    lineHeight: 20,
    fontSize: 14,
    flexWrap: 'wrap',
  },
  paginationContainer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 15,
    marginBottom: 15,
  },
  paginationButton: {
    backgroundColor: "#ccc",
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginHorizontal: 5,
    borderRadius: 5,
  },
  paginationButtonDisabled: {
    opacity: 0.5,
  },
  paginationText: {
    fontSize: 17,
    fontWeight: "bold",
  },
  feeDetailsContainer: {
    paddingLeft: 10,
    marginBottom: 15
  },
  feeDetailText: {
    fontSize: 15,
  },
});
