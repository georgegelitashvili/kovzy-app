import React, { useState, useEffect, useCallback, useContext, useRef, useReducer, useMemo } from "react";
import {
  StyleSheet,
  Dimensions,
  View,
  AppState,
  FlatList,
} from "react-native";

import { Text } from "react-native-paper";
import NetInfo from '@react-native-community/netinfo';

import { useAuthSession } from "../../context/AuthProvider";
import Loader from "../generate/loader";
import { LanguageContext } from "../Language";
import axiosInstance from "../../apiConfig/apiRequests";
import OrdersModal from "../modal/OrdersModal";
import OrdersModalEdit from "../modal/OrdersModalEdit";
import OrdersModalTimePicker from "../modal/OrdersModalTimePicker";
import ErrorDisplay from "../generate/ErrorDisplay";
import useErrorHandler from "../../hooks/useErrorHandler";
import eventEmitter from "../../utils/EventEmitter";

import NotificationSound from '../../utils/NotificationSound';
import NotificationManager from '../../utils/NotificationManager';
import { orderReducer, initialState } from '../../reducers/orderReducer';
import OrderCard from "./OrderCard";
import { handleDelaySet, handleSetDeliveryScheduled } from '../../utils/timeUtils';
import { useOrderDetails } from "../../hooks/useOrderDetails";
import useOrderPolling from "../../hooks/useOrderPolling";
import useListBottomPadding from "../../utils/useListBottomPadding";
import useRevealOrder from "../../hooks/useRevealOrder";
import { useNavigation } from "@react-navigation/native";
import { useHideReject } from "../../utils/rejectButtonSetting";
import { appAlert } from "../../utils/appAlert";
import { ORDER_CLOSED_EVENT } from "../../utils/orderEvents";

// This will be replaced with a dynamic calculation based on screen size
const initialWidth = Dimensions.get("window").width;
const getColumnsByScreenSize = (screenWidth) => {
  if (screenWidth < 750) return 1; // Mobile phones
  if (screenWidth < 960) return 2; // Tablets
  return 3; // Larger screens
};

const initialColumns = getColumnsByScreenSize(initialWidth);
const getCardSize = (width, columns) => width / columns - (columns > 1 ? 15 : 30);

export const EnteredOrdersList = () => {
  const { domain, branchid, user } = useAuthSession();
  const { dictionary, languageId } = useContext(LanguageContext);
  const listBottom = useListBottomPadding();
  const [state, dispatch] = useReducer(orderReducer, initialState);
  const {
    fetchBatchOrderDetails,
    fetchOrderDetailsLazy,
    fetchSingleOrderDetails,
    isOrderDetailsLoaded,
    isOrderLoading,
    clearOrderDetails,
    invalidateOrderDetails,
    pruneOrderDetails,
    getOrderDetails
  } = useOrderDetails();

  const NotificationSoundRef = useRef(null);
  // App setting: Reject hidden on this device (orders are rejected in the admin panel).
  const rejectRestricted = useHideReject();
  const [numColumns, setNumColumns] = useState(initialColumns);
  const [cardSize, setCardSize] = useState(getCardSize(initialWidth, initialColumns));
  const [isPickerVisible, setPickerVisible] = useState(false);
  const [pickerMode, setPickerMode] = useState('postpone'); // 'postpone' | 'schedule'
  const [editOrder, setEditOrder] = useState(null);
  const [isLanguageChangeLoading, setIsLanguageChangeLoading] = useState(false);
  const { error, clearError } = useErrorHandler();

  const options = useMemo(() => (domain ? {
    url_unansweredOrders: `https://${domain}/api/v1/admin/getUnansweredOrders`,
    url_delayOrders: `https://${domain}/api/v1/admin/postponeOrder`,
    url_deliveronRecheck: `https://${domain}/api/v1/admin/deliveronRecheck`,
    url_acceptOrder: `https://${domain}/api/v1/admin/acceptOrder`,
    url_rejectOrder: `https://${domain}/api/v1/admin/rejectOrder`,
    url_pushToken: `https://${domain}/api/v1/admin/storePushToken`,
    url_updateOrderCart: `https://${domain}/api/v1/admin/updateOrderCart`,
    url_setDeliveryScheduled: `https://${domain}/api/v1/admin/setDeliveryScheduled`,
    url_getZapioFulfillmentQuote: `https://${domain}/api/v1/admin/getZapioFulfillmentQuote`,
  } : {}), [domain]);
  const optionsIsLoaded = Boolean(domain && branchid);

  // Ids already seen in this session: only orders not in here ring the alert.
  const seenOrderIdsRef = useRef(new Set());
  const hasLoadedOnceRef = useRef(false);
  const isLanguageChangeInProgressRef = useRef(false);
  const abortControllerRef = useRef(null);
  const lastResponseKeyRef = useRef(null);
  const isOpenRef = useRef(state.isOpen);
  isOpenRef.current = state.isOpen;
  const loadingRef = useRef(state.loading);
  loadingRef.current = state.loading;

  const LOADER_TIMEOUT = 10000; // 10 seconds max for loader

  // Loader failsafe - force hide loader after timeout
  useEffect(() => {
    if (!state.loading) return undefined;
    const loaderTimeout = setTimeout(() => {
      dispatch({ type: 'SET_LOADING', payload: false });
    }, LOADER_TIMEOUT);
    return () => clearTimeout(loaderTimeout);
  }, [state.loading]);

  useEffect(() => {
    const subscription = Dimensions.addEventListener('change', ({ window }) => {
      const columns = getColumnsByScreenSize(window.width);
      setNumColumns(columns);
      setCardSize(getCardSize(window.width, columns));
    });
    return () => subscription?.remove();
  }, []);

  /**
   * One poll. Returns false on failure so the poller backs off. Alerts ring
   * once per order id; the first load rings if there are waiting orders.
   */
  const fetchEnteredOrders = useCallback(async () => {
    if (!user || !options.url_unansweredOrders || global.isLoggedOut) {
      return true;
    }

    const isLanguageChange = isLanguageChangeInProgressRef.current;
    abortControllerRef.current = new AbortController();

    try {
      const resp = await axiosInstance.post(
        options.url_unansweredOrders,
        {
          type: 0,
          page: 1,
          branchid,
          Languageid: languageId,
          postponeOrder: false,
        },
        { signal: abortControllerRef.current.signal }
      );

      const newOrders = resp.data.data || [];
      const newOrderIds = newOrders.map(o => o.id);
      const unseenIds = newOrderIds.filter(id => !seenOrderIdsRef.current.has(id));
      const firstLoad = !hasLoadedOnceRef.current;

      if (unseenIds.length > 0 && !isLanguageChange) {
        NotificationSoundRef.current?.orderReceived?.({
          orders: newOrders.filter((o) => unseenIds.includes(o.id)),
          kind: 'online',
          currency: resp.data.currency,
        }).catch(error => {
          console.warn("🔈 Sound error:", error);
        });
      }
      newOrderIds.forEach(id => seenOrderIdsRef.current.add(id));
      hasLoadedOnceRef.current = true;

      // Cart details for orders not loaded yet (new arrivals, or all after a language change)
      const ordersNeedingDetails = newOrderIds.filter(id => !isOrderDetailsLoaded(id));
      if (ordersNeedingDetails.length > 0) {
        try {
          await fetchBatchOrderDetails(ordersNeedingDetails, false);
        } catch (e) {
          console.error('❌ Order detail fetch failed', e);
        }
      }
      pruneOrderDetails(newOrderIds);

      // Most polls return exactly what is on screen: skip the state update so
      // the list and its cards don't re-render every poll.
      const responseKey = JSON.stringify([newOrders, resp.data.fees, resp.data.currency, resp.data.scheduled, resp.data.default_preparation_time]);
      if (responseKey !== lastResponseKeyRef.current || firstLoad || isLanguageChange) {
        lastResponseKeyRef.current = responseKey;
        dispatch({
          type: 'SET_ORDERS',
          payload: {
            orders: newOrders,
            fees: resp.data.fees,
            currency: resp.data.currency,
            scheduled: resp.data.scheduled,
            defaultPrepTime: resp.data.default_preparation_time,
            loading: false
          }
        });
      } else if (loadingRef.current) {
        dispatch({ type: 'SET_LOADING', payload: false });
      }

      // Every poll: it also tells the side menu this count is fresh (an
      // unchanged count doesn't re-render it).
      eventEmitter.emit('orderBadgeUpdate', { type: 0, count: newOrders.length });
      return true;
    } catch (error) {
      const isCancelled =
        error?.name === 'AbortError' ||
        error?.name === 'CanceledError' ||
        error?.code === 'ERR_CANCELED' ||
        error?.originalError?.name === 'CanceledError' ||
        error?.message?.includes?.('canceled');
      if (isCancelled) {
        return true;
      }
      if (__DEV__) {
        console.log('[EnteredOrdersList] Fetch error:', error?.type || error?.message);
      }
      dispatch({ type: 'SET_LOADING', payload: false });
      return false;
    } finally {
      if (isLanguageChange) {
        isLanguageChangeInProgressRef.current = false;
        setIsLanguageChangeLoading(false);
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

  const handleRefresh = useCallback(() => {
    refreshOrders();
  }, [refreshOrders]);

  // Language switch: drop the in-flight request (old language) and reload
  // everything without ringing for orders that were already on screen.
  const prevLanguageIdRef = useRef(languageId);
  useEffect(() => {
    if (prevLanguageIdRef.current === languageId) return;
    prevLanguageIdRef.current = languageId;
    if (!optionsIsLoaded || !user) return;

    isLanguageChangeInProgressRef.current = true;
    setIsLanguageChangeLoading(true);
    lastResponseKeyRef.current = null;
    abortControllerRef.current?.abort();
    refreshOrders();
  }, [languageId, optionsIsLoaded, user, refreshOrders]);

  // Switching domain or branch: start from an empty list.
  useEffect(() => {
    dispatch({ type: 'SET_ORDERS', payload: { orders: [], fees: [], currency: "", scheduled: [], loading: Boolean(domain && branchid) } });
    clearOrderDetails();
    seenOrderIdsRef.current.clear();
    hasLoadedOnceRef.current = false;
    lastResponseKeyRef.current = null;
    NotificationSoundRef.current?.stopSound?.();
  }, [domain, branchid, clearOrderDetails]);

  // Initialize notifications (registers once per branch; see PushNotificationManager)
  useEffect(() => {
    if (!optionsIsLoaded) return;
    NotificationManager.initialize(options, branchid, NotificationSoundRef, dictionary).catch((error) => {
      console.error('Error initializing NotificationManager:', error);
    });
  }, [optionsIsLoaded, options, branchid]);

  const handleToggleContent = useCallback((id) => {
    dispatch({ type: 'TOGGLE_CONTENT', payload: id });

    // Lazy load when expanding if details are missing (or prior fetch failed)
    if (!isOpenRef.current.includes(id) && !isOrderDetailsLoaded(id)) {
      fetchOrderDetailsLazy(id);
    }
  }, [isOrderDetailsLoaded, fetchOrderDetailsLazy]);

  const handleAcceptOrder = useCallback(async (itemId, itemTakeAway) => {
    try {
      // Check internet connection first
      const netInfo = await NetInfo.fetch();
      if (!netInfo.isConnected || netInfo.isInternetReachable === false) {
        dispatch({ type: 'SET_LOADING', payload: false });
        appAlert(
          dictionary["general.alerts"] || "შეტყობინება",
          dictionary["connection.required"] || "ინტერნეტ კავშირი საჭიროა შეკვეთების დასამუშავებლად",
          [{ text: dictionary["okay"] || "კარგი" }], { kind: "error" }
        );
        return;
      }

      dispatch({ type: 'SET_LOADING', payload: true });

      if (itemTakeAway === 1) {
        // Set both modal state and loading state in a single batch
        dispatch({
          type: 'BATCH_UPDATE',
          payload: {
            loading: false,
            modalState: {
              visible: true,
              modalType: 'accept',
              itemId: itemId,
              itemTakeAway: itemTakeAway
            }
          }
        });
        return;
      }

      const response = await axiosInstance.post(options.url_deliveronRecheck, {
        orderId: itemId,
      });

      // Prepare state updates to be dispatched together
      const updates = { loading: false };

      if (response.data?.data?.original?.content.length !== 0) {
        updates.deliveron = response.data.data;
        updates.modalState = {
          visible: true,
          modalType: 'accept',
          itemId: itemId,
          itemTakeAway: itemTakeAway
        };

        // Dispatch all state updates in a single action
        dispatch({
          type: 'BATCH_UPDATE',
          payload: updates
        });
      } else if (response.data?.data?.original?.content.length === 0) {
        dispatch({
          type: 'BATCH_UPDATE',
          payload: {
            loading: false,
            deliveron: []
          }
        });

        appAlert(dictionary["general.alerts"] || "Alert", dictionary["dv.empty"], [
          {
            text: dictionary["okay"] || "კარგი",
            onPress: () => {
              dispatch({
                type: 'SET_DELIVERON_DATA',
                payload: []
              });
            }
          },
        ], { kind: "error" });
      }
    } catch (error) {
      console.error('Error in handleAcceptOrder:', error);
      dispatch({
        type: 'BATCH_UPDATE',
        payload: {
          loading: false,
          deliveron: []
        }
      });
    }
  }, [options.url_deliveronRecheck, dictionary]);

  const handleRejectOrder = useCallback(async (id) => {
    // Check internet connection first
    const netInfo = await NetInfo.fetch();
    if (!netInfo.isConnected || netInfo.isInternetReachable === false) {
      dispatch({ type: 'SET_LOADING', payload: false });
      appAlert(
        dictionary["general.alerts"] || "შეტყობინება",
        dictionary["connection.required"] || "ინტერნეტ კავშირი საჭიროა შეკვეთების დასამუშავებლად",
        [{ text: dictionary["okay"] || "კარგი" }], { kind: "error" }
      );
      return;
    }
    
    dispatch({ type: 'SET_LOADING', payload: true });
    
    dispatch({
      type: 'SET_MODAL_STATE',
      payload: {
        visible: true,
        modalType: 'reject',
        itemId: id,
        itemTakeAway: null
      }
    });
    
    dispatch({ type: 'SET_LOADING', payload: false });
  }, [dictionary]);

  const handleDelayOrder = useCallback((id, scheduledTime) => {
    dispatch({ type: 'SET_LOADING', payload: true });
    dispatch({ type: 'SET_MODAL_STATE', payload: { itemId: id } });
    dispatch({ type: 'SET_DELIVERY_SCHEDULED', payload: scheduledTime });
    setPickerMode('postpone');
    setPickerVisible(true);
    dispatch({ type: 'SET_LOADING', payload: false });
  }, []);

  const handleScheduleOrder = useCallback((id) => {
    dispatch({ type: 'SET_LOADING', payload: true });
    dispatch({ type: 'SET_MODAL_STATE', payload: { itemId: id } });
    setPickerMode('schedule');
    setPickerVisible(true);
    dispatch({ type: 'SET_LOADING', payload: false });
  }, []);

  const handleModalClose = useCallback(() => {
    dispatch({ type: 'RESET_MODAL_STATE' });
  }, []);

  const handleDelaySetWrapper = useCallback(async (delay) => {
    if (pickerMode === 'schedule') {
      await handleSetDeliveryScheduled({
        delay,
        itemId: state.itemId,
        options,
        dictionary,
        setLoadingOptions: (value) => dispatch({ type: 'SET_LOADING_OPTIONS', payload: value }),
        setPickerVisible,
        setLoading: (value) => dispatch({ type: 'SET_LOADING', payload: value }),
        onSuccess: () => {
          refreshOrders();
        },
      });
      return;
    }

    const params = {
      delay,
      deliveryScheduled: state.deliveryScheduled,
      scheduled: state.scheduled,
      itemId: state.itemId,
      options,
      dictionary,
      setLoadingOptions: (value) => dispatch({ type: 'SET_LOADING_OPTIONS', payload: value }),
      setPostponeOrder: (value) => dispatch({ type: 'SET_POSTPONE_ORDER', payload: value }),
      setPickerVisible,
      setLoading: (value) => dispatch({ type: 'SET_LOADING', payload: value })
    };

    await handleDelaySet(params);
  }, [pickerMode, state.deliveryScheduled, state.scheduled, state.itemId, options, dictionary, refreshOrders]);

  const handleEditOrder = useCallback(async (item) => {
    const orderIdStr = String(item.id);
    let details = getOrderDetails(orderIdStr);
    if (!details || details.length === 0) {
      details = await fetchSingleOrderDetails(orderIdStr);
    }
    setEditOrder({ order: item, orderData: details || [] });
  }, [getOrderDetails, fetchSingleOrderDetails]);

  const handleEditClose = useCallback(() => {
    setEditOrder(null);
  }, []);

  const handleOrderUpdated = useCallback(async (orderId) => {
    invalidateOrderDetails(orderId);
    lastResponseKeyRef.current = null;
    refreshOrders();
    if (isOpenRef.current.includes(orderId)) {
      await fetchSingleOrderDetails(String(orderId));
    }
  }, [invalidateOrderDetails, refreshOrders, fetchSingleOrderDetails]);

  // New-order popup → this list: scroll to the tapped order, expand and outline it.
  const navigation = useNavigation();
  const listRef = useRef(null);
  const openIdsRef = useRef(state.isOpen);
  openIdsRef.current = state.isOpen;
  const ensureOrderOpen = useCallback((id) => {
    if (!openIdsRef.current.includes(id)) handleToggleContent(id);
  }, [handleToggleContent]);
  const showThisList = useCallback(() => {
    navigation.navigate("Orders", { screen: "Order", params: { screen: "EnteredOrders" } });
  }, [navigation]);
  const { highlightIds, revealOrder, onScrollToIndexFailed } = useRevealOrder({
    listRef,
    orders: state.orders,
    numColumns,
    ensureOpen: ensureOrderOpen,
    navigateToList: showThisList,
  });


  // Memoize order details per order to avoid unnecessary re-renders
  const renderOrderCard = useCallback(({ item }) => {
    const orderDataForItem = getOrderDetails(item.id) || [];
    const detailsLoading = isOrderLoading(item.id) ||
      (state.isOpen.includes(item.id) && !isOrderDetailsLoaded(item.id));
    return (
      <View style={{
        width: cardSize,
        marginHorizontal: 5
      }}>
        <OrderCard
          key={item.id}
          item={item}
          currency={state.currency}
          isOpen={state.isOpen.includes(item.id)}
          fees={state.fees}
          scheduled={state.scheduled}
          dictionary={dictionary}
          orderData={orderDataForItem}
          detailsLoading={detailsLoading}
          onToggle={handleToggleContent}
          onAccept={handleAcceptOrder}
          onDelay={handleDelayOrder}
          onSchedule={handleScheduleOrder}
          onReject={handleRejectOrder}
          onEdit={handleEditOrder}
          loading={state.loading}
          highlighted={highlightIds.includes(item.id)}
          rejectRestricted={rejectRestricted}
        />
      </View>
    );
  }, [rejectRestricted, highlightIds, state.currency, state.isOpen, state.fees, state.scheduled, state.loading, dictionary, getOrderDetails, isOrderLoading, isOrderDetailsLoaded, handleToggleContent, handleAcceptOrder, handleDelayOrder, handleScheduleOrder, handleRejectOrder, handleEditOrder, cardSize]);

  const keyExtractor = useCallback((item) => String(item.id), []);

  // The alert sound never keeps ringing in the background or after unmount;
  // orders still waiting ring again on return.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'background') {
        NotificationSoundRef.current?.stopSound?.();
      } else if (nextAppState === 'active') {
        // Orders still waiting ring again when the merchant comes back
        // (the poller refreshes right away on resume).
        seenOrderIdsRef.current.clear();
      }
    });
    return () => {
      subscription.remove();
      NotificationSoundRef.current?.stopSound?.();
    };
  }, []);

  useEffect(() => {
    const logoutListenerId = eventEmitter.addEventListener('forceLogout', () => {
      dispatch({ type: 'RESET_ALL_STATE' });
      seenOrderIdsRef.current.clear();
      hasLoadedOnceRef.current = false;
      lastResponseKeyRef.current = null;
      setIsLanguageChangeLoading(false);
      isLanguageChangeInProgressRef.current = false;
      NotificationSoundRef.current?.stopSound?.();
    });
    return () => eventEmitter.removeEventListener(logoutListenerId);
  }, []);

  return (
    <View style={styles.container}>
      {state.loadingOptions && <Loader />}
      <NotificationSound ref={NotificationSoundRef} onOpenOrder={revealOrder} />
      {(state.loading || isLanguageChangeLoading) && <Loader show={state.loading || isLanguageChangeLoading} />}
      {!isLanguageChangeLoading && (
        <>
          <ErrorDisplay 
            error={error} 
            onDismiss={clearError} 
            style={styles.errorDisplay} 
          />
          {state.visible && (
            <OrdersModal
              isVisible={state.visible}
              onChangeState={handleModalClose}
              orders={state.orders}
              hasItemId={state.itemId}
              deliveron={state.deliveron}
              deliveronOptions={state.deliveronOptions}
              type={state.modalType}
              options={options}
              takeAway={state.itemTakeAway}
              PendingOrders={true}
              defaultPrepTime={state.defaultPrepTime}
              currency={state.currency}
            />
          )}
          <OrdersModalEdit
            visible={!!editOrder}
            onClose={handleEditClose}
            order={editOrder?.order}
            orderData={editOrder?.orderData}
            currency={state.currency}
            updateUrl={options.url_updateOrderCart}
            onUpdated={handleOrderUpdated}
          />
          <OrdersModalTimePicker
            visible={isPickerVisible}
            mode={pickerMode}
            order={state.orders.find((item) => item.id == state.itemId) ?? null}
            deliveryScheduled={state.deliveryScheduled}
            minMinutes={pickerMode === "postpone" ? state.scheduled?.delay_time : 0}
            initialMinutes={30}
            loading={state.loadingOptions}
            title={
              pickerMode === "schedule"
                ? dictionary["orders.scheduleOrder"]
                : dictionary["orders.postponeOrder"] || dictionary["orders.scheduleOrder"]
            }
            onConfirm={handleDelaySetWrapper}
            onClose={() => {
              setPickerVisible(false);
              setPickerMode("postpone");
              dispatch({ type: "SET_LOADING_OPTIONS", payload: false });
            }}
          />
          <FlatList
            ref={listRef}
            onScrollToIndexFailed={onScrollToIndexFailed}
            key={`flat-list-${numColumns}`}
            data={state.orders}
            renderItem={renderOrderCard}
            keyExtractor={keyExtractor}
            numColumns={numColumns}
            removeClippedSubviews={true}
            maxToRenderPerBatch={10}
            windowSize={10}
            initialNumToRender={10}
            onEndReachedThreshold={0.5}
            contentContainerStyle={[
              styles.listContainer,
              { paddingHorizontal: 5, paddingBottom: listBottom }
            ]}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text>{dictionary["orders.noOrders"]}</Text>
              </View>
            }
            refreshing={state.loading}
            onRefresh={handleRefresh}
          />
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  errorDisplay: {
    zIndex: 1000, 
    width: '92%',
    alignSelf: 'center',
  },
  listContainer: {
    padding: 5,
    paddingBottom: 20,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    flex: 1,
    margin: 5,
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