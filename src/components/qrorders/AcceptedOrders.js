import React, { useState, useEffect, useCallback, useContext, useRef } from "react";
import {
  StyleSheet,
  Dimensions,
  View,
  TouchableOpacity,
  FlatList,
  RefreshControl,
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
import OrdersDetail from "../OrdersDetail";
import OrdersModal from "../modal/OrdersModalQr";
import { useOrderDetails } from "../../hooks/useOrderDetails";
import OrderCardActions from "../orders/OrderCardActions";
import OrderCardFrame, { orderStatusChip } from "../orders/OrderCardFrame";
import useListBottomPadding from "../../utils/useListBottomPadding";
import useRevealOrder from "../../hooks/useRevealOrder";
import useShowAcceptedOrder from "../../hooks/useShowAcceptedOrder";
import { useHideReject } from "../../utils/rejectButtonSetting";
import { ORDER_CLOSED_EVENT } from "../../utils/orderEvents";
import eventEmitter from "../../utils/EventEmitter";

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
    pruneOrderDetails,
    getOrderDetails
  } = useOrderDetails();

  const [page, setPage] = useState(0);
  // Bumped after every fetch, so a just-accepted order can be looked for in fresh data.
  const [fetchSeq, setFetchSeq] = useState(0);
  const lastFetchAtRef = useRef(0);
  const [options, setOptions] = useState({
    url_getAcceptedOrders: "",
    url_checkOrderStatus: "",
    url_orderPrepared: "",
    url_rejectOrder: "",
  }); // api options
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
  const decrement = () => { setPage(page - 1); setLoading(true)  };

  const toggleContent = useCallback((value) => {
    if (isOpen.includes(value)) {
      // Currently collapsed - expand it by removing from the closed list
      setOpenState(isOpen.filter((i) => i !== value));
    } else {
      // Currently expanded - collapse it by adding to the closed list
      setOpenState([...isOpen, value]);
    }
  }, [isOpen]);

  const apiOptions = useCallback(() => {
    setOptions({
      url_getAcceptedOrders: `https://${domain}/api/v1/admin/getAcceptedOrders`,
      url_checkOrderStatus: `https://${domain}/api/v1/admin/checkOrderStatus`,
      url_orderPrepared: `https://${domain}/api/v1/admin/orderPrepared`,
      url_rejectOrder: `https://${domain}/api/v1/admin/rejectOrder`,
    });
  }, [domain]);

  const showModal = (type) => {
    setModalType(type);
    setVisible(true);
  };
  // Update layout on dimension change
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

  const fetchAcceptedOrders = async () => {
    const startedAt = Date.now();
    if (!user || !options.url_getAcceptedOrders) return;

    try {
      const resp = await axiosInstance.post(options.url_getAcceptedOrders, JSON.stringify({
        Pagination: {
          limit: PAGE_SIZE,
          page: page
        },
        Languageid: languageId,
        branchid: branchid,
        type: 1
      }));
      
      const data = resp.data.data;
      const feesData = resp.data.fees;
      
      setOrders(data);
      lastFetchAtRef.current = startedAt; // when this data was asked for
      setFetchSeq((n) => n + 1);
      setFees(feesData);
      setCurrency(resp.data.currency);
      
      // Details are cached per order; only orders not loaded yet are fetched.
      if (data && data.length > 0) {
        const orderIds = data.map(order => order.id);
        pruneOrderDetails(orderIds);
        await fetchBatchOrderDetails(orderIds, true);
      }
      
    } catch (error) {
      console.log('Error fetching accepted orders:', error);
      const statusCode = error?.status || 'Unknown';
      console.log('Status code accepted orders:', statusCode);
      return false; // polling backs off on failure
    } finally {
      setLoading(false);
    }
  };

  const onChangeModalState = useCallback((newState) => {
    setVisible(newState);
    if (!newState) {  // If the modal is closed
      setLoading(false);  // Reset loading state
      setLoadingOptions(false);  // Reset options loading state
    }
    setItemId(null);
    if (!newState) {  // Only fetch new orders when closing the modal
      fetchAcceptedOrders();
    }
  }, [fetchAcceptedOrders]);

  useEffect(() => {
    if (domain && branchid) {
      apiOptions();
    } else if (domain || branchid) {
      setOrders([]);
    }
  }, [domain, branchid, apiOptions]);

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
      setLoadingOptions(true);
    }
  }, [itemId]);

  const renderAcceptedOrder = ({ item }) => {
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
          kind="qr"
          statusChip={orderStatusChip(item.status ?? 1, dictionary)}
          isOpen={!isOpen.includes(item.id)}
          onToggle={toggleContent}
          waitAlert={false}
          orderData={getOrderDetails(item.id) || []}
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
    kind: "qr",
    orders,
    fetchSeq,
    lastFetchAt: lastFetchAtRef,
    isLastPage,
    goToNextPage,
    revealOrder,
  });

  if (loading || loadingDetails) {
    return <Loader show={loading || loadingDetails} />;
  }

  return (
    <View style={{ flex: 1, width: width, }}>
      {loadingOptions ? <Loader /> : null}
      {visible ? (
        <OrdersModal
          isVisible={visible}
          onChangeState={onChangeModalState}
          orders={orders}
          hasItemId={itemId}
          type={modalType}
          options={options}
          PendingOrders={false}
          currency={currency}
        />
      ) : null}
      <FlatList
        ref={listRef}
        onScrollToIndexFailed={onScrollToIndexFailed}
        key={`flat-list-${numColumns}`}
        numColumns={numColumns}
        data={orders}
        renderItem={renderAcceptedOrder}
        keyExtractor={keyExtractor}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 12 }}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={true}
        refreshControl={
          <RefreshControl refreshing={loading || loadingDetails} onRefresh={fetchAcceptedOrders} />
        }
      />

      <View style={[styles.paginationContainer, { marginBottom: listBottom - 9 }]}>
        <TouchableOpacity
          onPress={() => {
            decrement();
          }}
          disabled={page === 0}
        >
          <Text
            style={[
              styles.paginationButton,
              page === 0 && styles.paginationButtonDisabled,
            ]}
          >
            {dictionary["prevPage"]}
          </Text>
        </TouchableOpacity>
        <Text style={styles.paginationText}>{page}</Text>
        <TouchableOpacity
          onPress={() => {
            increment();
          }}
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
    paddingVertical: 10,
    lineHeight: 24,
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
