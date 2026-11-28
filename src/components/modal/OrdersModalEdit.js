import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Text, TextInput } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import axiosInstance from '../../apiConfig/apiRequests';
import { LanguageContext } from '../Language';
import { productColors as C, translate } from '../products/productsUi';
import AcceptSheet, { AcceptFooter, acceptBodyStyles as sheetBody } from './AcceptSheet';
import { appAlert } from "../../utils/appAlert";

// ---- Cart helpers (unchanged: what is sent to updateOrderCart is the same) ----

function cloneCart(orderData) {
  return (Array.isArray(orderData) ? orderData : []).map((product) => ({
    id: product.id,
    product_id: product.product_id,
    name: product.name,
    type: product.type,
    amount: Number(product.amount) || 0,
    originalAmount: Number(product.amount) || 0,
    price: Number(product.price) || 0,
    product_price: Number(product.product_price) || 0,
    deleted: false,
    children: (product.children || []).map((child) => ({
      id: child.id,
      product_id: child.product_id,
      name: child.name,
      amount: Number(child.amount) || 0,
      originalAmount: Number(child.amount) || 0,
      price: Number(child.price) || 0,
      product_price: Number(child.product_price) || 0,
      deleted: false,
      customizables: (child.customizables || []).map((cust) => ({
        id: cust.id,
        name: cust.name,
        packs: (cust.packs || []).map((pack) => ({
          id: pack.id,
          name: pack.name,
          quantity: Number(pack.quantity) || 1,
          originalQuantity: Number(pack.quantity) || 1,
          price_modifier: Number(pack.price_modifier) || 0,
          customizable_pack_id: pack.customizable_pack_id,
          parent_id: cust.id,
          deleted: false,
        })),
      })),
    })),
    customizables: (product.customizables || []).map((cust) => ({
      id: cust.id,
      name: cust.name,
      packs: (cust.packs || []).map((pack) => ({
        id: pack.id,
        name: pack.name,
        quantity: Number(pack.quantity) || 1,
        originalQuantity: Number(pack.quantity) || 1,
        price_modifier: Number(pack.price_modifier) || 0,
        customizable_pack_id: pack.customizable_pack_id,
        parent_id: cust.id,
        deleted: false,
      })),
    })),
  }));
}

function estimatePrice(products, initialPrice) {
  let total = Number(initialPrice) || 0;

  products.forEach((product) => {
    const unitPrice =
      product.originalAmount > 0
        ? product.price / product.originalAmount
        : product.price;

    if (product.deleted) {
      total -= product.price;
      return;
    }

    const qtyDelta = product.amount - product.originalAmount;
    total += qtyDelta * unitPrice;

    const allCustomizables = [
      ...(product.customizables || []),
      ...((product.children || []).flatMap((child) =>
        (child.customizables || []).map((cust) => ({
          ...cust,
          childDeleted: child.deleted,
          childAmount: child.amount,
          childOriginalAmount: child.originalAmount,
        }))
      )),
    ];

    (product.children || []).forEach((child) => {
      if (child.deleted) {
        total -= child.price;
      } else {
        const childUnit =
          child.originalAmount > 0
            ? child.price / child.originalAmount
            : child.price;
        total += (child.amount - child.originalAmount) * childUnit;
      }
    });

    allCustomizables.forEach((cust) => {
      if (cust.childDeleted) {
        return;
      }
      (cust.packs || []).forEach((pack) => {
        // Deleted packs contribute 0; delta from original reverses their share of initialPrice
        const effectiveQty = pack.deleted ? 0 : Number(pack.quantity) || 0;
        total +=
          pack.price_modifier * (effectiveQty - pack.originalQuantity);
      });
    });
  });

  return Math.max(0, total);
}

function collectChanges(products) {
  const productPayload = [];
  const collectionItems = [];
  const packs = [];

  products.forEach((product) => {
    productPayload.push({
      id: product.id,
      product_id: product.product_id,
      deleted: product.deleted,
      quantity: product.deleted ? 0 : product.amount,
    });

    (product.children || []).forEach((child) => {
      collectionItems.push({
        id: child.id,
        parent_id: product.id,
        deleted: child.deleted || product.deleted,
        quantity: child.deleted || product.deleted ? 0 : child.amount,
      });

      (child.customizables || []).forEach((cust) => {
        (cust.packs || []).forEach((pack) => {
          packs.push({
            id: pack.id,
            deleted: pack.deleted || child.deleted || product.deleted,
            quantity: pack.deleted || child.deleted || product.deleted ? 0 : pack.quantity,
            parent_id: cust.id,
            customizable_id: cust.id,
            customizable_pack_id: pack.customizable_pack_id,
          });
        });
      });
    });

    (product.customizables || []).forEach((cust) => {
      (cust.packs || []).forEach((pack) => {
        packs.push({
          id: pack.id,
          deleted: pack.deleted || product.deleted,
          quantity: pack.deleted || product.deleted ? 0 : pack.quantity,
          parent_id: cust.id,
          customizable_id: cust.id,
          customizable_pack_id: pack.customizable_pack_id,
        });
      });
    });
  });

  return { products: productPayload, collectionItems, packs };
}

function clampQuantity(nextValue, max) {
  const parsed = Number(nextValue);
  const safeValue = Number.isFinite(parsed) ? parsed : 0;
  const min = 0;
  const hasMax = Number.isFinite(Number(max));
  const upper = hasMax ? Math.max(min, Number(max)) : Number.POSITIVE_INFINITY;
  return Math.min(upper, Math.max(min, safeValue));
}

/** True when anything differs from the order as it was opened. */
function hasCartChanges(products) {
  const packsChanged = (packs) =>
    (packs || []).some((pack) => pack.deleted || Number(pack.quantity) !== pack.originalQuantity);
  return products.some((product) =>
    product.deleted ||
    product.amount !== product.originalAmount ||
    (product.customizables || []).some((cust) => packsChanged(cust.packs)) ||
    (product.children || []).some((child) =>
      child.deleted ||
      child.amount !== child.originalAmount ||
      (child.customizables || []).some((cust) => packsChanged(cust.packs))
    )
  );
}

const money = (value) => (Number(value) || 0).toFixed(2);

/**
 * − value + stepper. Items can only be reduced (max = the ordered amount),
 * so it shows "max N" under the value.
 */
function QuantityStepper({ value, max, disabled, onChange, compact = false, t }) {
  const numericValue = Number(value) || 0;
  const maxValue = Number.isFinite(Number(max)) ? Number(max) : null;
  const minusDisabled = disabled || numericValue <= 0;
  const plusDisabled = disabled || (maxValue != null && numericValue >= maxValue);
  const size = compact ? 40 : 44;

  return (
    <View style={styles.stepperWrap}>
      <View style={[styles.stepper, { height: size }, disabled && styles.stepperDisabled]}>
        <TouchableOpacity
          style={[styles.stepperBtn, { width: size, height: size }, minusDisabled && styles.dim]}
          disabled={minusDisabled}
          onPress={() => onChange(clampQuantity(numericValue - 1, maxValue))}
          accessibilityRole="button"
          accessibilityLabel={t('orders.decrease', 'Decrease')}
        >
          <MaterialCommunityIcons name="minus" size={20} color={C.text} />
        </TouchableOpacity>
        <TextInput
          mode="flat"
          dense
          keyboardType="decimal-pad"
          value={String(numericValue)}
          editable={!disabled}
          underlineColor="transparent"
          activeUnderlineColor="transparent"
          selectionColor={C.linkBlue}
          style={[styles.stepperInput, { height: size }]}
          contentStyle={styles.stepperInputContent}
          theme={{ colors: { background: 'transparent', primary: C.linkBlue }, roundness: 0 }}
          accessibilityLabel={t('orders.quantity', 'Quantity')}
          onChangeText={(text) => {
            const cleaned = text.replace(/[^0-9.]/g, '');
            if (cleaned === '' || cleaned === '.') {
              onChange(0);
              return;
            }
            onChange(clampQuantity(parseFloat(cleaned), maxValue));
          }}
        />
        <TouchableOpacity
          style={[styles.stepperBtn, { width: size, height: size }, plusDisabled && styles.dim]}
          disabled={plusDisabled}
          onPress={() => onChange(clampQuantity(numericValue + 1, maxValue))}
          accessibilityRole="button"
          accessibilityLabel={t('orders.increase', 'Increase')}
        >
          <MaterialCommunityIcons name="plus" size={20} color={C.text} />
        </TouchableOpacity>
      </View>
      {maxValue != null && (
        <Text style={styles.stepperMax}>{t('orders.maxQuantity', 'max {n}', { n: maxValue })}</Text>
      )}
    </View>
  );
}

/** "Remove" / "Undo" for an item. Compact = icon only (pack rows). */
function RemoveToggle({ removed, disabled, onPress, compact = false, t }) {
  const label = removed ? t('orders.undoRemove', 'Undo') : t('orders.removeItem', 'Remove');
  const color = removed ? C.linkBlue : C.redText;
  return (
    <TouchableOpacity
      style={[styles.removeBtn, compact && styles.removeBtnCompact, disabled && styles.dim]}
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={compact ? { top: 6, bottom: 6, left: 6, right: 6 } : undefined}
    >
      <MaterialCommunityIcons name={removed ? 'undo' : 'delete-outline'} size={20} color={color} />
      {!compact && <Text style={[styles.removeText, { color }]}>{label}</Text>}
    </TouchableOpacity>
  );
}

function ChangeBadge({ removed, changed, t }) {
  if (!removed && !changed) return null;
  return (
    <View style={[styles.badge, removed ? styles.badgeRemoved : styles.badgeChanged]}>
      <Text style={[styles.badgeText, { color: removed ? C.redText : C.amberText }]}>
        {removed ? t('orders.removedBadge', 'Removed') : t('orders.changedBadge', 'Changed')}
      </Text>
    </View>
  );
}

const unitOf = (item) => (item.originalAmount > 0 ? item.price / item.originalAmount : item.price);

export default function OrdersModalEdit({
  visible,
  onClose,
  order,
  orderData,
  currency,
  updateUrl,
  onUpdated,
}) {
  const { dictionary } = useContext(LanguageContext);
  const t = useCallback((key, fallback, vars) => translate(dictionary, key, fallback, vars), [dictionary]);
  const { width } = useWindowDimensions();
  const isWide = width >= 600;
  const [products, setProducts] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setProducts(cloneCart(orderData));
    }
  }, [visible, orderData]);

  const initialPrice = Number(order?.price) || 0;
  const estimatedPrice = useMemo(
    () => estimatePrice(products, initialPrice),
    [products, initialPrice]
  );
  const changed = useMemo(() => hasCartChanges(products), [products]);
  const difference = estimatedPrice - initialPrice;
  const unit = currency ? ` ${currency}` : '';

  const updateProduct = useCallback((productId, updater) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? updater(p) : p))
    );
  }, []);

  const handleSave = useCallback(() => {
    appAlert(
      dictionary['general.alerts'] || 'Alert',
      dictionary['orders.confirmUpdateOrder'] ||
        'Are you sure you want to save the changes?',
      [
        { text: dictionary['cancel'] || 'Cancel', style: 'cancel' },
        {
          text: dictionary['okay'] || 'OK',
          onPress: async () => {
            if (!updateUrl || !order?.id) {
              return;
            }
            setSaving(true);
            try {
              const changes = collectChanges(products);
              const response = await axiosInstance.post(updateUrl, {
                orderId: order.id,
                products: JSON.stringify(changes.products),
                collectionItems: JSON.stringify(changes.collectionItems),
                packs: JSON.stringify(changes.packs),
              });

              const payload = response?.data?.data ?? response?.data;
              if (payload?.success) {
                appAlert(
                  dictionary['general.alerts'] || 'Alert',
                  dictionary['orders.updateSuccess'] ||
                    'Order was updated successfully',
                  undefined,
                  { kind: 'success' }
                );
                onUpdated?.(order.id, payload);
                onClose?.();
              } else {
                if (payload?.message) console.log('[edit order] server message:', payload.message);
                appAlert(
                  dictionary['general.alerts'] || 'Alert',
                  dictionary['orders.updateError'] || 'Failed to update order',
                  undefined,
                  { kind: 'error' }
                );
              }
            } catch (error) {
              console.log('[edit order] failed:', error?.type, error?.message);
              // Connection problems get their own translated text.
              const connectionTypes = ['NO_INTERNET', 'REQUEST_TIMEOUT', 'NETWORK_ERROR', 'CONNECTION_REFUSED', 'SSL_ERROR'];
              const typeText = connectionTypes.includes(error?.type) ? dictionary?.[`errors.${error.type}`] : null;
              appAlert(
                dictionary['general.alerts'] || 'Alert',
                typeText || dictionary['orders.updateError'] || 'Failed to update order',
                undefined,
                { kind: 'error' }
              );
            } finally {
              setSaving(false);
            }
          },
        },
      ]
    );
  }, [dictionary, updateUrl, order, products, onUpdated, onClose]);

  const renderPacks = (packs, onPackChange, parentDeleted) =>
    (packs || []).map((pack) => {
      const removed = pack.deleted || parentDeleted;
      return (
        <View key={`pack-${pack.id}`} style={[styles.packRow, removed && styles.removedRow]}>
          <View style={styles.packInfo}>
            <Text style={[styles.packName, removed && styles.strike]} numberOfLines={2}>{pack.name}</Text>
            {Number(pack.price_modifier) !== 0 && (
              <Text style={styles.packPrice}>{`+${money(pack.price_modifier)}${unit}`}</Text>
            )}
          </View>
          <QuantityStepper
            value={pack.quantity}
            max={pack.originalQuantity}
            disabled={removed}
            onChange={(quantity) => onPackChange(pack.id, { quantity })}
            compact
            t={t}
          />
          <RemoveToggle
            removed={pack.deleted}
            disabled={parentDeleted}
            compact
            onPress={() =>
              onPackChange(
                pack.id,
                pack.deleted
                  ? { deleted: false, quantity: pack.originalQuantity }
                  : { deleted: true, quantity: 0 }
              )
            }
            t={t}
          />
        </View>
      );
    });

  const isTakeaway = Number(order?.take_away) === 1;
  const chips = [];
  if (order) {
    chips.push({
      icon: isTakeaway ? 'shopping-outline' : 'moped-outline',
      text: isTakeaway ? (dictionary['orders.takeAway'] || 'Takeaway') : t('orders.delivery', 'Delivery'),
      tone: 'blue',
    });
    if (order.payment_type) chips.push({ text: String(order.payment_type) });
  }

  return (
    <AcceptSheet
      visible={visible}
      onClose={onClose}
      title={t('orders.editOrderTitle', 'Edit order #{id}', { id: order?.id ?? '' })}
      chips={chips}
      closeLabel={dictionary['close'] || 'Close'}
    >
      <View style={sheetBody.wrapper}>
        <ScrollView
          style={sheetBody.body}
          contentContainerStyle={[sheetBody.bodyContent, isWide && sheetBody.bodyContentWide]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.summary}>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>{t('orders.originalTotal', 'Ordered')}</Text>
              <Text style={[styles.summaryValue, changed && styles.strikeMuted]}>
                {`${money(initialPrice)}${unit}`}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabelStrong}>{t('orders.newTotal', 'New total')}</Text>
              <View style={styles.summaryRight}>
                {changed && difference !== 0 && (
                  <View style={[styles.diff, difference < 0 ? styles.diffDown : styles.diffUp]}>
                    <Text style={[styles.diffText, { color: difference < 0 ? C.greenText : C.amberText }]}>
                      {`${difference < 0 ? '−' : '+'}${money(Math.abs(difference))}`}
                    </Text>
                  </View>
                )}
                <Text style={styles.summaryValueStrong}>{`${money(estimatedPrice)}${unit}`}</Text>
              </View>
            </View>
            <View style={styles.summaryNote}>
              <MaterialCommunityIcons name="information-outline" size={16} color={C.textMuted} />
              <Text style={styles.summaryNoteText}>
                {t('orders.editHint', 'Items can only be reduced or removed. The customer is charged the new total when you accept the order.')}
              </Text>
            </View>
          </View>

          {products.map((product) => {
            const productChanged = !product.deleted && product.amount !== product.originalAmount;
            return (
              <View key={`product-${product.id}`} style={[styles.card, product.deleted && styles.cardRemoved]}>
                <View style={styles.itemHeader}>
                  <View style={styles.itemInfo}>
                    <Text style={[styles.itemName, product.deleted && styles.strike]} numberOfLines={2}>
                      {product.name}
                    </Text>
                    <View style={styles.itemMeta}>
                      <Text style={styles.itemPrice}>
                        {`${money(unitOf(product) * (product.deleted ? product.originalAmount : product.amount))}${unit}`}
                      </Text>
                      <ChangeBadge removed={product.deleted} changed={productChanged} t={t} />
                    </View>
                  </View>
                  <RemoveToggle
                    removed={product.deleted}
                    onPress={() => updateProduct(product.id, (p) => ({ ...p, deleted: !p.deleted }))}
                    t={t}
                  />
                </View>

                <QuantityStepper
                  value={product.amount}
                  max={product.originalAmount}
                  disabled={product.deleted}
                  onChange={(amount) => updateProduct(product.id, (p) => ({ ...p, amount }))}
                  t={t}
                />

                {(product.children || []).map((child) => {
                  const childRemoved = child.deleted || product.deleted;
                  const childChanged = !childRemoved && child.amount !== child.originalAmount;
                  return (
                    <View key={`child-${child.id}`} style={[styles.child, childRemoved && styles.removedRow]}>
                      <View style={styles.itemHeader}>
                        <View style={styles.itemInfo}>
                          <Text style={[styles.childName, childRemoved && styles.strike]}>{child.name}</Text>
                          <ChangeBadge removed={child.deleted && !product.deleted} changed={childChanged} t={t} />
                        </View>
                        <RemoveToggle
                          removed={child.deleted}
                          disabled={product.deleted}
                          onPress={() =>
                            updateProduct(product.id, (p) => ({
                              ...p,
                              children: (p.children || []).map((c) =>
                                c.id === child.id ? { ...c, deleted: !c.deleted } : c
                              ),
                            }))
                          }
                          t={t}
                        />
                      </View>
                      <QuantityStepper
                        value={child.amount}
                        max={child.originalAmount}
                        disabled={childRemoved}
                        onChange={(amount) =>
                          updateProduct(product.id, (p) => ({
                            ...p,
                            children: (p.children || []).map((c) =>
                              c.id === child.id ? { ...c, amount } : c
                            ),
                          }))
                        }
                        compact
                        t={t}
                      />
                      {(child.customizables || []).map((cust) => (
                        <View key={`cust-${cust.id}`} style={styles.custBlock}>
                          <Text style={styles.custName}>{cust.name}</Text>
                          {renderPacks(
                            cust.packs,
                            (packId, patch) =>
                              updateProduct(product.id, (p) => ({
                                ...p,
                                children: (p.children || []).map((c) =>
                                  c.id !== child.id
                                    ? c
                                    : {
                                        ...c,
                                        customizables: (c.customizables || []).map((cu) =>
                                          cu.id !== cust.id
                                            ? cu
                                            : {
                                                ...cu,
                                                packs: (cu.packs || []).map((pk) =>
                                                  pk.id === packId ? { ...pk, ...patch } : pk
                                                ),
                                              }
                                        ),
                                      }
                                ),
                              })),
                            childRemoved
                          )}
                        </View>
                      ))}
                    </View>
                  );
                })}

                {(product.customizables || []).map((cust) => (
                  <View key={`pcust-${cust.id}`} style={styles.custBlock}>
                    <Text style={styles.custName}>{cust.name}</Text>
                    {renderPacks(
                      cust.packs,
                      (packId, patch) =>
                        updateProduct(product.id, (p) => ({
                          ...p,
                          customizables: (p.customizables || []).map((cu) =>
                            cu.id !== cust.id
                              ? cu
                              : {
                                  ...cu,
                                  packs: (cu.packs || []).map((pk) =>
                                    pk.id === packId ? { ...pk, ...patch } : pk
                                  ),
                                }
                          ),
                        })),
                      product.deleted
                    )}
                  </View>
                ))}
              </View>
            );
          })}
        </ScrollView>

        <AcceptFooter
          onCancel={onClose}
          onAccept={handleSave}
          label={saving
            ? t('orders.saving', 'Saving…')
            : changed
              ? t('orders.saveChangesTotal', 'Save · {total}', { total: `${money(estimatedPrice)}${unit}` })
              : t('orders.noChanges', 'No changes')}
          cancelLabel={dictionary['cancel'] || 'Cancel'}
          loading={saving}
          disabled={!changed || products.length === 0}
          confirmColor={C.linkBlue}
          confirmIcon="content-save-outline"
        />
      </View>
    </AcceptSheet>
  );
}

const styles = StyleSheet.create({
  summary: {
    gap: 8,
    padding: 14,
    borderRadius: 12,
    backgroundColor: C.screen,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  summaryRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  summaryLabel: {
    fontSize: 14,
    color: C.textMuted,
  },
  summaryLabelStrong: {
    fontSize: 16,
    fontWeight: '700',
    color: C.text,
  },
  summaryValue: {
    fontSize: 15,
    color: C.text,
  },
  summaryValueStrong: {
    fontSize: 20,
    fontWeight: '700',
    color: '#000',
  },
  strikeMuted: {
    textDecorationLine: 'line-through',
    color: C.textMuted,
  },
  diff: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  diffDown: {
    backgroundColor: C.greenBg,
  },
  diffUp: {
    backgroundColor: C.amberBg,
  },
  diffText: {
    fontSize: 13,
    fontWeight: '700',
  },
  summaryNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 2,
  },
  summaryNoteText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: C.textMuted,
  },
  card: {
    gap: 10,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.divider,
    backgroundColor: '#fff',
  },
  cardRemoved: {
    backgroundColor: C.screen,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  itemInfo: {
    flex: 1,
    gap: 4,
  },
  itemName: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
    color: C.text,
  },
  itemMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  itemPrice: {
    fontSize: 14,
    color: C.textMuted,
  },
  strike: {
    textDecorationLine: 'line-through',
    color: C.textMuted,
  },
  badge: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  badgeChanged: {
    backgroundColor: C.amberBg,
  },
  badgeRemoved: {
    backgroundColor: C.redBg,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  removeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: 6,
  },
  removeBtnCompact: {
    width: 44,
    justifyContent: 'center',
    paddingHorizontal: 0,
  },
  removeText: {
    fontSize: 14,
    fontWeight: '600',
  },
  stepperWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: C.border,
    backgroundColor: '#fff',
    overflow: 'hidden',
  },
  stepperDisabled: {
    opacity: 0.45,
  },
  stepperBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperInput: {
    width: 56,
    backgroundColor: 'transparent',
    paddingHorizontal: 0,
  },
  stepperInputContent: {
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '600',
    paddingHorizontal: 0,
  },
  stepperMax: {
    fontSize: 12,
    color: C.textMuted,
  },
  child: {
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: C.dividerSoft,
  },
  childName: {
    fontSize: 15,
    fontWeight: '500',
    color: C.text,
  },
  removedRow: {
    opacity: 0.6,
  },
  custBlock: {
    gap: 6,
    paddingTop: 4,
  },
  custName: {
    fontSize: 13,
    fontWeight: '600',
    color: C.textMuted,
  },
  packRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 4,
  },
  packInfo: {
    flex: 1,
    minWidth: 120,
  },
  packName: {
    fontSize: 14,
    color: C.text,
  },
  packPrice: {
    fontSize: 12,
    color: C.textMuted,
  },
  dim: {
    opacity: 0.4,
  },
});
