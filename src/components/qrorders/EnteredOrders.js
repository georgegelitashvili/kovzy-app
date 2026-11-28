import React, { useState, useEffect, useCallback, useContext, useRef, useMemo } from "react";
import {
  StyleSheet,
  Dimensions,
  View,
  TouchableOpacity,
  AppState,
  FlatList
} from "react-native";

import { Text, Divider, Card } from "react-native-paper";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import SimpleLineIcons from "@expo/vector-icons/SimpleLineIcons";

import { useAuthSession } from "../../context/AuthProvider";
import Loader from "../generate/loader";
import { LanguageContext } from "../Language";
import axiosInstance from "../../apiConfig/apiRequests";
import OrdersDetail from "../OrdersDetail";
import OrdersModal from "../modal/OrdersModalQr";
import OrderCardActions from "../orders/OrderCardActions";
import OrderCardFrame, { orderStatusChip } from "../orders/OrderCardFrame";
import useRevealOrder from "../../hooks/useRevealOrder";
import { useNavigation } from "@react-navigation/native";

import NotificationSound from '../../utils/NotificationSound';
import NotificationManager from '../../utils/NotificationManager';
import { useOrderDetails } from "../../hooks/useOrderDetails";
import useOrderPolling from "../../hooks/useOrderPolling";
import eventEmitter from "../../utils/EventEmitter";
import useListBottomPadding from "../../utils/useListBottomPadding";
import { useHideReject } from "../../utils/rejectButtonSetting";
import { ORDER_CLOSED_EVENT } from "../../utils/orderEvents";

const initialWidth = Dimensions.get("window").width;
const getColumnsByScreenSize = (screenWidth) => {
  if (screenWidth < 600) return 1; // Mobile phones
  if (screenWidth < 960) return 2; // Tablets
  return 3; // Larger screens
};

const initialColumns = getColumnsByScreenSize(initialWidth);

// render entered orders function
export const EnteredOrdersList = () => {
  const { domain, branchid, user } = useAuthSession();
  const { dictionary, languageId } = useContext(LanguageContext);
  const listBottom = useListBottomPadding();
  const {
    loadingDetails,
    fetchBatchOrderDetails,
    fetchOrderDetailsLazy,
    isOrderDetailsLoaded,
    clearOrderDetails,
    pruneOrderDetails,
    getOrderDetails
  } = useOrderDetails();
  const NotificationSoundRef = useRef(null);
  const [orders, setOrders] = useState([]);
  // App setting: Reject hidden on this device (orders are rejected in the admin panel).
  const rejectRestricted = useHideReject();
  const [fees, setFees] = useState([]);
  const [currency, setCurrency] = useState("");
  const [defaultPrepTime, setDefaultPrepTime] = useState(null);
  const [visible, setVisible] = useState(false);
  const [itemId, setItemId] = useState(null);
  const [itemTakeAway, setItemTakeAway] = useState(null);
  const [isOpen, setOpenState] = useState([]);
  const [modalType, setModalType] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [width, setWidth] = useState(initialWidth);
  const [numColumns, setNumColumns] = useState(initialColumns);

  const options = useMemo(() => (domain ? {
    url_unansweredOrders: `https://${domain}/api/v1/admin/getUnansweredOrders`,
    url_acceptOrder: `https://${domain}/api/v1/admin/acceptOrder`,
    url_rejectOrder: `https://${domain}/api/v1/admin/rejectOrder`,
    url_pushToken: `https://${domain}/api/v1/admin/storePushToken`,
  } : {}), [domain]);
  const optionsIsLoaded = Boolean(domain && branchid);

  // Ids already seen in this session: only orders not in here ring the alert.
  const seenOrderIdsRef = useRef(new Set());
  const isLanguageChangeInProgressRef = useRef(false);
  const abortControllerRef = useRef(null);
  const lastResponseKeyRef = useRef(null);
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;

  const onChangeModalState = useCallback(() => {
    setVisible(false);
    setLoadingOptions(false);
    setItemId(null);
  }, []);

  // `isOpen` holds the collapsed cards (cards start expanded).
  const toggleContent = useCallback((value) => {
    const collapsed = isOpenRef.current.includes(value);
    if (collapsed && !isOrderDetailsLoaded(value)) {
      fetchOrderDetailsLazy(value);
    }
    setOpenState(prev => (prev.includes(value) ? prev.filter((i) => i !== value) : [...prev, value]));
  }, [isOrderDetailsLoaded, fetchOrderDetailsLazy]);

  const showModal = (type) => {
    setModalType(type);
    setVisible(true);
  };

  useEffect(() => {
    const subscription = Dimensions.addEventListener('change', ({ window }) => {
      setWidth(window.width);
      setNumColumns(getColumnsByScreenSize(window.width));
    });
    return () => subscription?.remove();
  }, []);

  /** One poll. Returns false on failure so the poller backs off. */
  const fetchEnteredOrders = useCallback(async () => {
    if (!user || !options.url_unansweredOrders || global.isLoggedOut) {
      return true;
    }

    const isLanguageChange = isLanguageChangeInProgressRef.current;
    abortControllerRef.current = new AbortController();

    try {
      const resp = await axiosInstance.post(options.url_unansweredOrders, {
        type: 1,
        page: 1,
        branchid: branchid,
        Languageid: languageId,
      }, { signal: abortControllerRef.current.signal });
      const data = resp.data.data || [];
      const newOrderIds = data.map(order => order.id);

      const unseenIds = newOrderIds.filter(id => !seenOrderIdsRef.current.has(id));
      if (unseenIds.length > 0 && !isLanguageChange && AppState.currentState === 'active') {
        NotificationSoundRef.current?.orderReceived?.({
          orders: data.filter((o) => unseenIds.includes(o.id)),
          kind: 'qr',
          currency: resp.data.currency,
        });
      }
      newOrderIds.forEach(id => seenOrderIdsRef.current.add(id));

      const ordersNeedingDetails = newOrderIds.filter(id => !isOrderDetailsLoaded(id));
      if (ordersNeedingDetails.length > 0) {
        await fetchBatchOrderDetails(ordersNeedingDetails, false);
      }
      pruneOrderDetails(newOrderIds);

      // Older backends don't send it: keep what we have.
      if (resp.data.default_preparation_time !== undefined) {
        setDefaultPrepTime(resp.data.default_preparation_time);
      }

      // Skip the state update when nothing changed, so cards don't re-render every poll.
      const responseKey = JSON.stringify([data, resp.data.fees, resp.data.currency]);
      if (responseKey !== lastResponseKeyRef.current || isLanguageChange) {
        lastResponseKeyRef.current = responseKey;
        setOrders(data);
        setFees(resp.data.fees);
        setCurrency(resp.data.currency);
        setOpenState(prev => prev.filter(id => newOrderIds.includes(id)));
      }

      // Every poll: it also tells the side menu this count is fresh (an
      // unchanged count doesn't re-render it).
      eventEmitter.emit('orderBadgeUpdate', { type: 1, count: data.length });
      return true;
    } catch (error) {
      const isCancelled =
        error?.name === 'AbortError' ||
        error?.name === 'CanceledError' ||
        error?.code === 'ERR_CANCELED' ||
        error?.originalError?.name === 'CanceledError' ||
        error?.message?.includes?.('canceled');
      if (isCancelled) return true;
      if (__DEV__) {
        console.log('[QR EnteredOrders] Fetch error:', error?.type || error?.message);
      }
      return false;
    } finally {
      setLoading(false);
      if (isLanguageChange) {
        isLanguageChangeInProgressRef.current = false;
      }
    }
  }, [
    user,
    options.url_unansweredOrders,
    branchid,
    languageId,
    isOrderDetailsLoaded,
    fetchBatchOrderDetails,
    pruneOrderDetails,
  ]);

  const refreshOrders = useOrderPolling(fetchEnteredOrders, {
    enabled: optionsIsLoaded && Boolean(user),
  });

  // Rejected in a popup: reload at once instead of waiting for the next poll.
  useEffect(() => {
    const id = eventEmitter.addEventListener(ORDER_CLOSED_EVENT, () => refreshOrders());
    return () => eventEmitter.removeEventListener(id);
  }, [refreshOrders]);

  // Language switch: drop the in-flight request (old language) and reload.
  const prevLanguageIdRef = useRef(languageId);
  useEffect(() => {
    if (prevLanguageIdRef.current === languageId) return;
    prevLanguageIdRef.current = languageId;
    if (!optionsIsLoaded || !user) return;

    isLanguageChangeInProgressRef.current = true;
    setLoading(true);
    lastResponseKeyRef.current = null;
    abortControllerRef.current?.abort();
    refreshOrders();
  }, [languageId, optionsIsLoaded, user, refreshOrders]);

  // Switching domain or branch: start from an empty list.
  useEffect(() => {
    setOrders([]);
    setOpenState([]);
    setLoading(Boolean(domain && branchid));
    clearOrderDetails();
    seenOrderIdsRef.current.clear();
    lastResponseKeyRef.current = null;
  }, [domain, branchid, clearOrderDetails]);

  // The alert stops in the background; orders still waiting ring again on return.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'background') {
        NotificationSoundRef.current?.stopSound?.();
      } else if (nextAppState === 'active') {
        seenOrderIdsRef.current.clear();
      }
    });
    return () => {
      subscription.remove();
      NotificationSoundRef.current?.stopSound?.();
    };
  }, []);

  // Registers once per branch; see PushNotificationManager.
  useEffect(() => {
    if (!optionsIsLoaded) return;
    NotificationManager.initialize(options, branchid, NotificationSoundRef, dictionary).catch((error) => {
      console.error('Error initializing NotificationManager:', error);
    });
  }, [optionsIsLoaded, options, branchid]);

  // New-order popup → this list: scroll to the tapped order, expand and outline it.
  const navigation = useNavigation();
  const listRef = useRef(null);
  const ensureOrderOpen = useCallback((id) => {
    // Here an id in isOpen means the card is collapsed.
    if (isOpenRef.current.includes(id)) toggleContent(id);
  }, [toggleContent]);
  const showThisList = useCallback(() => {
    navigation.navigate("QrOrders", { screen: "QrOrdersScreen", params: { screen: "EnteredOrders" } });
  }, [navigation]);
  const { highlightIds, revealOrder, onScrollToIndexFailed } = useRevealOrder({
    listRef,
    orders,
    numColumns,
    ensureOpen: ensureOrderOpen,
    navigateToList: showThisList,
  });


  const renderEnteredOrdersList = ({ item }) => {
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
          currency={currency}
          fees={fees}
          kind="qr"
          statusChip={orderStatusChip(item.status ?? 0, dictionary)}
          isOpen={!isOpen.includes(item.id)}
          onToggle={toggleContent}
          orderData={getOrderDetails(item.id) || []}
          highlighted={highlightIds.includes(item.id)}
        >
          <OrderCardActions
            rejectRestricted={rejectRestricted}
            onAccept={() => {
              setItemId(item.id);
              setItemTakeAway(item.take_away);
              showModal("accept");
            }}
            onReject={() => {
              setItemId(item.id);
              setItemTakeAway(null);
              showModal("reject");
            }}
          />
        </OrderCardFrame>
      </View>
    )
  };

  return (
    <View style={{ flex: 1, width: width }}>
      {loadingOptions ? <Loader /> : null}

      <NotificationSound ref={NotificationSoundRef} onOpenOrder={revealOrder} />

      {visible && (
        <OrdersModal
          isVisible={visible}
          onChangeState={onChangeModalState}
          orders={orders}
          hasItemId={itemId}
          type={modalType}
          options={options}
          takeAway={itemTakeAway}
          PendingOrders={true}
          defaultPrepTime={defaultPrepTime}
          currency={currency}
        />
      )}

      {(loading || loadingDetails) ? (
        <Loader show={loading || loadingDetails} />
      ) : (
        <FlatList
          ref={listRef}
          onScrollToIndexFailed={onScrollToIndexFailed}
          key={`flat-list-${numColumns}`}
          numColumns={numColumns}
          data={orders}
          renderItem={renderEnteredOrdersList}
          keyExtractor={(item) => String(item.id)}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: listBottom }}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews={true}
          maxToRenderPerBatch={10}
          windowSize={10}
          initialNumToRender={10}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "flex-start",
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
    flexWrap: 'nowrap',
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
  feeDetailsContainer: {
    paddingLeft: 10,
    marginBottom: 15
  },
  feeDetailText: {
    fontSize: 15,
  },
  modalContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.7)",
  },
  modalContent: {
    backgroundColor: "#fff",
    borderRadius: 10,
    padding: 20,
    elevation: 5,
    width: "80%",
  },
});