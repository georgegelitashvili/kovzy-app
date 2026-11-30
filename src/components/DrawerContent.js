import React, { useState, useContext, useEffect, useRef, useCallback } from "react";
import { View, StyleSheet, Pressable, AppState } from "react-native";
import { DrawerContentScrollView } from "@react-navigation/drawer";
import { useNavigationState } from "@react-navigation/native";
import { Text } from "react-native-paper";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthSession, useAuthActions } from "../context/AuthProvider";
import { getBranchDisplayName } from "../hooks/useBranchToggle";
import { productColors as C, translate } from "./products/productsUi";
import axiosInstance from "../apiConfig/apiRequests";
import { LanguageContext } from "./Language";
import eventEmitter from "../utils/EventEmitter";
import { CONNECTION_EVENTS } from "../utils/connectionMonitor";

const FALLBACK_POLL_INTERVAL = 30000;

export default function DrawerContent(props) {
  const { navigation, ...otherProps } = props;
  const { domain, branchid, branchName, branchEnabled, user } = useAuthSession();
  const { logout, setIsLoading } = useAuthActions();
  const { dictionary, userLanguage } = useContext(LanguageContext);
  const t = useCallback((key, fallback, vars) => translate(dictionary, key, fallback, vars), [dictionary]);
  const insets = useSafeAreaInsets();
  const [qrOrdersBadge, setQrOrdersBadge] = useState(0);
  const [onlineOrdersBadge, setOnlineOrdersBadge] = useState(0);
  const intervalRef = useRef(null);

  const activeDrawerRoute = useNavigationState((state) => {
    if (!state?.routes?.length) return null;
    return state.routes[state.index]?.name ?? null;
  });

  // When each badge count last came from an order screen. Those screens stay
  // mounted (and polling) once opened, so the menu only fetches a count no
  // screen has reported recently, e.g. QR orders before that tab is opened.
  const lastReportRef = useRef({ 0: 0, 1: 0 });

  const clearPollingInterval = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const fetchUnansweredOrders = useCallback(async () => {
    if (!domain || !branchid) return;

    const now = Date.now();
    const stale = (type) => now - lastReportRef.current[type] > FALLBACK_POLL_INTERVAL;
    const requests = [];
    if (stale(1)) {
      requests.push(
        axiosInstance.post(`https://${domain}/api/v1/admin/getUnansweredOrders`, { type: 1, branchid }, { timeout: 5000 })
          .then((res) => setQrOrdersBadge(res.data?.data?.length || 0))
      );
    }
    if (stale(0)) {
      requests.push(
        axiosInstance.post(`https://${domain}/api/v1/admin/getUnansweredOrders`, { type: 0, branchid, postponeOrder: false }, { timeout: 5000 })
          .then((res) => setOnlineOrdersBadge(res.data?.data?.length || 0))
      );
    }

    const results = await Promise.allSettled(requests);
    if (__DEV__) {
      results.filter((r) => r.status === 'rejected').forEach((r) => {
        console.log("[DrawerContent] Badge poll failed:", r.reason?.type || r.reason?.message);
      });
    }
  }, [branchid, domain]);

  const fetchUnansweredOrdersRef = useRef(fetchUnansweredOrders);
  fetchUnansweredOrdersRef.current = fetchUnansweredOrders;

  useEffect(() => {
    lastReportRef.current = { 0: 0, 1: 0 };
    fetchUnansweredOrdersRef.current();

    const badgeListener = eventEmitter.addEventListener('orderBadgeUpdate', ({ type, count }) => {
      lastReportRef.current[type] = Date.now();
      if (type === 0) {
        setOnlineOrdersBadge(count);
      } else if (type === 1) {
        setQrOrdersBadge(count);
      }
    });

    const retryListener = eventEmitter.addEventListener(CONNECTION_EVENTS.RETRY, () => {
      fetchUnansweredOrdersRef.current();
    });

    const logoutListener = () => {
      clearPollingInterval();
      setQrOrdersBadge(0);
      setOnlineOrdersBadge(0);
    };

    const logoutListenerId = eventEmitter.addEventListener('forceLogout', logoutListener);

    if (domain && branchid) {
      intervalRef.current = setInterval(
        () => {
          if (AppState.currentState === 'active') fetchUnansweredOrdersRef.current();
        },
        FALLBACK_POLL_INTERVAL
      );
    }

    return () => {
      clearPollingInterval();
      eventEmitter.removeEventListener(badgeListener);
      eventEmitter.removeEventListener(retryListener);
      eventEmitter.removeEventListener(logoutListenerId);
    };
  }, [branchid, clearPollingInterval, domain]);

  const onLogoutPressed = () => {
    setIsLoading(true);
    props.navigation.closeDrawer();
    clearPollingInterval();
    logout(props.navigation);
  };

  const go = (route, params) => {
    navigation.closeDrawer();
    navigation.navigate(route, params);
  };

  // The branch is opened and closed in Settings; the menu only shows its state.
  const branchTitle = getBranchDisplayName(branchName, userLanguage);
  const username = user?.username || "";
  const statusTitle = branchEnabled
    ? t("nav.branchOpen", "Open · accepting orders")
    : t("st.temporarilyClosed", "Temporarily closed");

  const groups = [
    {
      key: "orders",
      title: t("st.sectionOrders", "Orders"),
      items: [
        {
          key: "Orders",
          icon: "shopping-outline",
          label: dictionary["nav.onlineOrders"],
          badge: onlineOrdersBadge,
          onPress: () => go("Orders", { screen: "EnteredOrders" }),
        },
        {
          key: "QrOrders",
          icon: "qrcode-scan",
          label: dictionary["nav.QROrders"],
          badge: qrOrdersBadge,
          onPress: () => go("QrOrders", { screen: "QrOrdersScreen" }),
        },
      ],
    },
    {
      key: "manage",
      title: t("nav.manage", "Manage"),
      items: [
        {
          key: "Products",
          icon: "silverware-fork-knife",
          label: dictionary["nav.products"],
          onPress: () => go("Products"),
        },
        {
          key: "Reports",
          icon: "chart-bar",
          label: dictionary["nav.Reports"],
          onPress: () => go("Reports", { screen: "ReportsScreen" }),
        },
      ],
    },
    {
      key: "app",
      title: t("nav.app", "App"),
      items: [
        {
          key: "Settings",
          icon: "cog-outline",
          label: dictionary["settings"],
          onPress: () => go("Settings"),
        },
      ],
    },
  ];

  return (
    <DrawerContentScrollView
      {...otherProps}
      // Setting contentContainerStyle replaces the drawer's own status-bar
      // padding, so add the safe-area insets back plus some breathing room.
      contentContainerStyle={[
        styles.scrollContent,
        { paddingTop: insets.top + 16, paddingBottom: insets.bottom },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.branchRow}>
          <View style={styles.branchIcon} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <MaterialCommunityIcons name="storefront-outline" size={22} color={C.darkBlue} />
          </View>
          <View style={styles.flexText}>
            {!!branchTitle && <Text style={styles.branchName} numberOfLines={2}>{branchTitle}</Text>}
            {!!domain && <Text style={styles.muted} numberOfLines={1}>{domain}</Text>}
          </View>
        </View>

        <Pressable
          onPress={() => go("Settings")}
          accessibilityRole="button"
          accessibilityLabel={`${statusTitle}. ${t("nav.changeInSettings", "Change in Settings")}`}
          style={({ pressed }) => [
            styles.status,
            { backgroundColor: branchEnabled ? C.greenBg : C.redBg },
            pressed && styles.pressed,
          ]}
        >
          <View style={[styles.statusDot, { backgroundColor: branchEnabled ? C.green : C.redText }]} />
          <View style={styles.flexText}>
            <Text style={[styles.statusTitle, { color: branchEnabled ? C.greenText : C.redText }]}>
              {statusTitle}
            </Text>
            <Text style={styles.statusHint}>{t("nav.changeInSettings", "Change in Settings")}</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={20} color={C.textMuted} />
        </Pressable>
      </View>

      <View style={styles.nav}>
        {groups.map((group) => (
          <View key={group.key}>
            <Text style={styles.groupTitle}>{group.title.toUpperCase()}</Text>
            {group.items.map((item) => {
              const active = activeDrawerRoute === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={item.onPress}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={({ pressed }) => [styles.item, active && styles.itemActive, pressed && styles.pressed]}
                >
                  <MaterialCommunityIcons
                    name={item.icon}
                    size={22}
                    color={active ? C.darkBlue : C.textMuted}
                  />
                  <Text style={[styles.itemLabel, active && styles.itemLabelActive]} numberOfLines={1}>
                    {item.label}
                  </Text>
                  {item.badge > 0 && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{item.badge > 99 ? "99+" : item.badge}</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <View style={styles.footer}>
        <View style={styles.avatar} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Text style={styles.avatarText}>{(username || domain || "?").charAt(0).toUpperCase()}</Text>
        </View>
        <View style={styles.flexText}>
          {!!username && <Text style={styles.username} numberOfLines={1}>{username}</Text>}
          {!!domain && <Text style={styles.muted} numberOfLines={1}>{domain}</Text>}
        </View>
        <Pressable
          onPress={onLogoutPressed}
          accessibilityRole="button"
          accessibilityLabel={dictionary.logout || "Log out"}
          style={({ pressed }) => [styles.logoutButton, pressed && styles.pressed]}
        >
          <MaterialCommunityIcons name="logout" size={20} color={C.redText} />
        </Pressable>
      </View>
    </DrawerContentScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
  },
  header: {
    paddingTop: 8,
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.dividerSoft,
  },
  branchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  branchIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: C.chipBg,
    alignItems: "center",
    justifyContent: "center",
  },
  flexText: {
    flex: 1,
    gap: 2,
  },
  branchName: {
    fontSize: 17,
    fontWeight: "700",
    color: C.text,
  },
  muted: {
    fontSize: 13,
    color: C.textMuted,
  },
  status: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 52,
    paddingVertical: 6,
    paddingLeft: 12,
    paddingRight: 8,
    borderRadius: 14,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  statusTitle: {
    fontSize: 15,
    fontWeight: "600",
  },
  statusHint: {
    fontSize: 12,
    color: C.textMuted,
  },
  nav: {
    flex: 1,
    paddingHorizontal: 10,
    paddingTop: 4,
    paddingBottom: 12,
  },
  groupTitle: {
    paddingTop: 14,
    paddingBottom: 6,
    paddingHorizontal: 10,
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.4,
    color: C.textMuted,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  itemActive: {
    backgroundColor: C.chipBg,
  },
  itemLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: "500",
    color: C.text,
  },
  itemLabelActive: {
    fontWeight: "700",
    color: C.darkBlue,
  },
  badge: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 7,
    borderRadius: 12,
    backgroundColor: C.redText,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 20,
    borderTopWidth: 1,
    borderTopColor: C.dividerSoft,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: C.linkBlue,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },
  username: {
    fontSize: 14,
    fontWeight: "600",
    color: C.text,
  },
  logoutButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.redBg,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.7,
  },
});
