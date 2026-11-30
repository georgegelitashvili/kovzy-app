import React, { useContext, useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "react-native-paper";

import { LanguageContext } from "./Language";
import { productColors as C } from "./products/productsUi";

/** "Mozzarella ×2, Sulguni" — a pack's quantity shows only when it is more than 1. */
const packList = (packs) =>
  (packs || [])
    .map((pack) => {
      const qty = Number(pack.quantity) || 1;
      return qty > 1 ? `${pack.name} ×${qty}` : pack.name;
    })
    .join(", ");

/** One line per option group, always shown in full. */
function OptionGroups({ customizables, small = false }) {
  return (customizables || [])
    .filter((cust) => (cust.packs || []).length > 0)
    .map((cust, idx) => (
      <Text key={`cust-${cust.id ?? idx}`} style={[styles.group, small && styles.groupSmall]}>
        <Text style={styles.groupLabel}>{cust.name}:</Text> {packList(cust.packs)}
      </Text>
    ));
}

/**
 * The items of an order, from the order cart the screen already loaded.
 * Every option group is listed (never folded), and a collection's own
 * products are nested under it.
 *
 * @param {string|number} orderId
 * @param {Array} orderData  pre-fetched cart rows for the order
 * @param {Function} onDataLoaded  optional (orderId, rows) callback
 */
function OrdersDetail({ orderId, orderData, onDataLoaded, isLoading = false }) {
  const { dictionary } = useContext(LanguageContext);
  const articulLabel = dictionary["prod.articul"] || "Articul";

  const orderCart = useMemo(() => {
    if (orderData === undefined || orderData === null) return [];
    return Array.isArray(orderData) ? orderData : [orderData];
  }, [orderData]);

  useEffect(() => {
    onDataLoaded?.(orderId, orderCart);
  }, [orderId, orderCart, onDataLoaded]);

  if (isLoading && !orderCart.length) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>{dictionary["loading"] || "Loading..."}</Text>
      </View>
    );
  }

  if (!orderCart.length) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>{dictionary["orders.noDetails"] || "No order details available"}</Text>
      </View>
    );
  }

  return (
    <View style={styles.list}>
      {orderCart.map((item, index) => {
        const isCollection = item.type === 1 && (item.children || []).length > 0;
        return (
          <View
            key={`${item.cart_id ?? item.id ?? "item"}.${index}`}
            style={[styles.row, index > 0 && styles.rowDivider]}
          >
            <View style={styles.qty}>
              <Text style={styles.qtyText}>{`${Number(item.amount) || 1}×`}</Text>
            </View>
            <View style={styles.body}>
              <Text style={styles.name}>{item.name}</Text>
              {item.product_articul ? (
                <Text style={styles.articul}>{`${articulLabel}: ${item.product_articul}`}</Text>
              ) : null}

              {isCollection ? (
                <View style={styles.children}>
                  {item.children.map((child, cIdx) => (
                    <View key={`child-${child.id ?? cIdx}`} style={styles.childRow}>
                      <View style={styles.childQty}>
                        <Text style={styles.childQtyText}>{`${Number(child.amount) || 1}×`}</Text>
                      </View>
                      <View style={styles.body}>
                        <Text style={styles.childName}>{child.name}</Text>
                        {child.product_articul ? (
                          <Text style={styles.articul}>{`${articulLabel}: ${child.product_articul}`}</Text>
                        ) : null}
                        <OptionGroups customizables={child.customizables} small />
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <OptionGroups customizables={item.customizables} />
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export default React.memo(OrdersDetail, (prevProps, nextProps) =>
  prevProps.orderId === nextProps.orderId &&
  prevProps.orderData === nextProps.orderData &&
  prevProps.isLoading === nextProps.isLoading
);

const styles = StyleSheet.create({
  list: {
    borderTopWidth: 1,
    borderTopColor: C.divider,
  },
  row: {
    flexDirection: "row",
    gap: 10,
    paddingVertical: 10,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: C.dividerSoft,
  },
  qty: {
    minWidth: 34,
    height: 26,
    paddingHorizontal: 6,
    borderRadius: 8,
    backgroundColor: C.chipBg,
    alignItems: "center",
    justifyContent: "center",
  },
  qtyText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1f4f7a",
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  name: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "500",
    color: C.text,
  },
  articul: {
    fontSize: 12,
    color: C.textMuted,
  },
  group: {
    fontSize: 13,
    lineHeight: 18,
    color: C.textMuted,
  },
  groupSmall: {
    fontSize: 12,
    lineHeight: 17,
  },
  groupLabel: {
    fontWeight: "600",
    color: C.text,
  },
  children: {
    gap: 8,
    marginTop: 6,
    padding: 10,
    borderRadius: 8,
    backgroundColor: C.screen,
  },
  childRow: {
    flexDirection: "row",
    gap: 8,
  },
  childQty: {
    minWidth: 28,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  childQtyText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#1f4f7a",
  },
  childName: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "500",
    color: C.text,
  },
  empty: {
    paddingVertical: 16,
    alignItems: "center",
  },
  emptyText: {
    color: C.textMuted,
    textAlign: "center",
    fontSize: 14,
  },
});
