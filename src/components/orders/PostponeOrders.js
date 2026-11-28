import React, { useState, useEffect, useCallback, useContext } from "react";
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
import { deliveronErrorMessage, requestErrorMessage } from "../../utils/orderActionResponse";
import { Text, Divider, Card } from "react-native-paper";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import SimpleLineIcons from "@expo/vector-icons/SimpleLineIcons";

import { AuthContext } from "../../context/AuthProvider";
import Loader from "../generate/loader";
import { LanguageContext } from "../Language";
import axiosInstance from "../../apiConfig/apiRequests";
import OrdersDetail from "../OrdersDetail";
import OrdersModal from "../modal/OrdersModal";
import eventEmitter from '../../utils/EventEmitter';
import OrderCardActions from "./OrderCardActions";
import OrderCardFrame, { orderStatusChip } from "./OrderCardFrame";
import { useOrderDetails } from "../../hooks/useOrderDetails";
import useListBottomPadding from "../../utils/useListBottomPadding";
import { useHideReject } from "../../utils/rejectButtonSetting";
import { appAlert } from "../../utils/appAlert";
import { ORDER_CLOSED_EVENT } from "../../utils/orderEvents";

const POSTPONED_POLL_INTERVAL = 20000;

const getColumnsByScreenSize = (screenWidth) => {
  if (screenWidth < 600) return 1; // Mobile phones
  if (screenWidth < 960) return 2; // Tablets
  return 3; // Larger screens
};


// render entered orders function
export const PostponeOrders = () => {
    const { domain, branchid, user } = useContext(AuthContext);
    const [orders, setOrders] = useState([]);
    // App setting: Reject hidden on this device (orders are rejected in the admin panel).
    const rejectRestricted = useHideReject();
    const [fees, setFees] = useState([]);
    const [currency, setCurrency] = useState("");
    const [defaultPrepTime, setDefaultPrepTime] = useState(null);

    const [options, setOptions] = useState({
        url_unansweredOrders: "",
        url_deliveronRecheck: "",
        url_acceptOrder: "",
        url_rejectOrder: "",
        url_getZapioFulfillmentQuote: ""
    }); // api options
    const [deliveronOptions, setDeliveronOptions] = useState(null);
    const [isDeliveronOptions, setIsDeliveronOptions] = useState(false);

    const [deliveron, setDeliveron] = useState([]);
    const [visible, setVisible] = useState(false); // modal state
    const [itemId, setItemId] = useState(null); //item id for modal
    const [itemTakeAway, setItemTakeAway] = useState(null);
    const [isOpen, setOpenState] = useState([]); // my accordion state
    const [modalType, setModalType] = useState("");

    const [loading, setLoading] = useState(true);
    const [loadingOptions, setLoadingOptions] = useState(false);    const [width, setWidth] = useState(Dimensions.get('window').width);
    const [numColumns, setNumColumns] = useState(getColumnsByScreenSize(width));

    const { dictionary, languageId } = useContext(LanguageContext);
    const listBottom = useListBottomPadding();
    // Cart items for each postponed order, loaded like the other order lists.
    const {
        orderDetails,
        fetchBatchOrderDetails,
        pruneOrderDetails,
        getOrderDetails,
        isOrderLoading,
    } = useOrderDetails();

    const toggleContent = (value) => {
        setOpenState([...isOpen, value]);

        let index = isOpen.indexOf(value);
        if (index > -1) setOpenState([...isOpen.filter((i) => i !== value)]);
    };

    const apiOptions = useCallback(() => {
        setOptions({
            url_unansweredOrders: `https://${domain}/api/v1/admin/getPostponeOrder`,
            url_deliveronRecheck: `https://${domain}/api/v1/admin/deliveronRecheck`,
            url_acceptOrder: `https://${domain}/api/v1/admin/acceptOrder`,
            url_rejectOrder: `https://${domain}/api/v1/admin/rejectOrder`,
            url_getZapioFulfillmentQuote: `https://${domain}/api/v1/admin/getZapioFulfillmentQuote`,
        });
    }, [domain]);

    // modal show
    const showModal = (type) => {
        setModalType(type);
        setVisible(true);
    };    // Update layout on dimension change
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

    const fetchPostponeOrders = async () => {
        if (!user || !options.url_unansweredOrders) {
            return null;
        }
        try {
            const resp = await axiosInstance.post(options.url_unansweredOrders, {
                type: 0,
                branchid: branchid,
                Languageid: languageId,
                postponeOrder: true
            });
            const data = resp.data.data;
            const feesData = resp.data.fees;
            setOrders(data);
            setFees(feesData);
            setCurrency(resp.data.currency);
            // Load the items in the background; the list shows right away.
            const orderIds = (data || []).map((order) => order.id);
            pruneOrderDetails(orderIds);
            if (orderIds.length > 0) {
                fetchBatchOrderDetails(orderIds, false);
            }
            // Older backends don't send it: keep what we have.
            if (resp.data.default_preparation_time !== undefined) {
                setDefaultPrepTime(resp.data.default_preparation_time);
            }
        } catch (error) {
            console.log('Error fetching entered orders full:', error);
            const statusCode = error?.status || 'Unknown';
            console.log('Status code entered orders:', statusCode);
            // Polling backs off and the connection banner reports it; no app reload.
            return false;
        } finally {
            setLoading(false);
        }
    };

    const onChangeModalState = (newState) => {
        console.log("modal close: ", newState);
        setTimeout(() => {
            setVisible(false);
            setIsDeliveronOptions(false);
            setLoadingOptions(false);
            setLoading(false);
            setItemId(null);
            setDeliveron([]);
            fetchPostponeOrders();
        }, 0);
    };


    useEffect(() => {
        if (domain && branchid) {
            apiOptions();
        } else if (domain || branchid) {
            setOrders([]);
        }
        // Listen for forceLogout event to clear all orders and state
        const logoutListener = () => {
            setOrders([]);
            setFees([]);
            setCurrency("");
            setOpenState([]);
            setVisible(false);
            setItemId(null);
            setModalType("");
        };
        const logoutListenerId = eventEmitter.addEventListener('forceLogout', logoutListener);
        return () => {
            eventEmitter.removeEventListener(logoutListenerId);
        };
    }, [domain, branchid, apiOptions]);

    // Auto refresh while this tab is on screen (orders reaching their time,
    // accepted or changed on another device). Paused on other tabs/screens and
    // in the background; a push refreshes at once.
    const isFocused = useIsFocused();
    const refreshPostponed = useOrderPolling(fetchPostponeOrders, {
        enabled: isFocused && Boolean(user) && Boolean(options.url_unansweredOrders),
        interval: POSTPONED_POLL_INTERVAL,
    });
    useEffect(() => {
        refreshPostponed();
    }, [languageId, branchid, refreshPostponed]);

    // Rejected in a popup: off the list at once, then reload.
    useEffect(() => {
        const id = eventEmitter.addEventListener(ORDER_CLOSED_EVENT, ({ orderId } = {}) => {
            setOrders((prev) => (prev || []).filter((o) => String(o.id) !== String(orderId)));
            refreshPostponed();
        });
        return () => eventEmitter.removeEventListener(id);
    }, [refreshPostponed]);


    // set deliveron data
    useEffect(() => {
        // Exit early if `itemTakeAway` is null or 1
        if (itemTakeAway === null || itemTakeAway === 1) return;

        // If `itemId` is null, reset options and exit
        if (!itemId) {
            setIsDeliveronOptions(false);
            return;
        }

        // Update `deliveronOptions` and set flags if necessary
        setDeliveronOptions((prev) => ({
            ...prev,
            data: { orderId: itemId },
        }));
        setIsDeliveronOptions((prev) => prev || true);

    }, [itemId, itemTakeAway]);

    useEffect(() => {
        if (isDeliveronOptions && deliveronOptions.data.orderId) {
            setLoadingOptions(true);
            // Defined here, not inside .then(): the .catch below uses it too.
            const alertHandler = (message, shouldClearData = false) => appAlert(dictionary["general.alerts"] || "Alert", message, [
                {
                    text: dictionary["okay"] || "OK",
                    onPress: () => {
                        if (shouldClearData) {
                            setIsDeliveronOptions(false);
                            setLoadingOptions(false);
                            setDeliveronOptions(null);
                            // setDeliveron([]);
                        } else {
                            setVisible(false);
                            setLoadingOptions(false);
                            setIsDeliveronOptions(false);
                            setDeliveronOptions(null);
                            setItemId(null);
                            // setDeliveron([]);
                        }
                    },
                },
            ], { kind: "error" });

            axiosInstance
                .post(options.url_deliveronRecheck, deliveronOptions.data)
                .then((resp) => resp.data.data)
                .then((data) => {
                    const { status, content } = data.original ?? {};
                    // Handle status -1 or -2 and module off case
                    if (status === -2 && content === "Module is off") {
                        alertHandler(deliveronErrorMessage(data.original, dictionary), true);
                        setDeliveron(data);
                    } else if (status === -1) {
                        alertHandler(dictionary["orders.actionFailed"] || dictionary["errors.GENERAL"]);
                    } else if (Array.isArray(content) && content.length === 0) {
                        alertHandler(dictionary["dv.empty"]);
                    } else {
                        setDeliveron(data);
                        setLoadingOptions(false);
                    }
                })
                .catch((error) => alertHandler(requestErrorMessage(error, dictionary)));
        }
    }, [isDeliveronOptions, deliveronOptions]);

    // Plain render function: a component declared here would remount every card each render.
    const renderPostponeOrder = ({ item }) => {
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
                  currency={currency}
                  fees={fees}
                  isOpen={!isOpen.includes(item.id)}
                  onToggle={toggleContent}
                  statusChip={orderStatusChip(item.status ?? 0, dictionary)}
                  waitAlert={false}
                  orderData={getOrderDetails(item.id) || []}
                  detailsLoading={isOrderLoading(item.id)}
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
        <View style={styles.container}>
            {loadingOptions && <Loader />}
            {loading && <Loader show={loading} />}

            {visible && (
                <OrdersModal
                    isVisible={visible}
                    onChangeState={onChangeModalState}
                    orders={orders}
                    hasItemId={itemId}
                    deliveron={deliveron ?? null}
                    deliveronOptions={deliveronOptions}
                    type={modalType}
                    options={options}
                    takeAway={itemTakeAway}
                    PendingOrders={true}
                    defaultPrepTime={defaultPrepTime}
                    currency={currency}
                />
            )}
            
            <FlatList
                key={`flat-list-${numColumns}`}
                numColumns={numColumns}
                data={orders}
                spacing={10}
                renderItem={renderPostponeOrder}
                extraData={orderDetails}
                keyExtractor={(item) => (item && item.id ? item.id.toString() : '')}
                style={{ flex: 1 }}
                contentContainerStyle={{ paddingBottom: listBottom }}
                refreshControl={
                    <RefreshControl refreshing={loading} onRefresh={fetchPostponeOrders} />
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
        color: '#333',
    },
    modalContainer: {
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
        backgroundColor: "rgba(0, 0, 0, 0.7)", // Semi-transparent background
    },
    modalContent: {
        backgroundColor: "#fff",
        borderRadius: 10,
        padding: 20,
        elevation: 5,
        width: "80%",
    },
});