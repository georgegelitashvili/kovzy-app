import React, { useEffect, useContext, useRef, useImperativeHandle, forwardRef, useState } from 'react';
import { View, AppState, Modal, StyleSheet, useWindowDimensions, Pressable, ScrollView } from 'react-native';
import { Text, Button } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LanguageContext } from '../components/Language';
import * as Sentry from '@sentry/react-native';
import { getNotificationSound, DEFAULT_SOUND_ID } from './notificationSounds';
import { productColors as C, translate } from '../components/products/productsUi';
import { ACCEPT_GREEN } from '../components/modal/AcceptSheet';
import { orderTypeChip, orderPayPill, parseOrderDate } from '../components/orders/OrderCardFrame';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Order alerts must be heard even when an iPhone's ring switch is on silent.
setAudioModeAsync({ playsInSilentMode: true }).catch(() => { });

/**
 * Order alert sound + new-order popup.
 * props.onOpenOrder({ orderId, newIds }): called when the merchant taps an order in
 * the popup (orderId set) or "View all" (orderId null); the list screen navigates
 * to itself, scrolls to the order(s) and highlights them.
 */
const NotificationSound = forwardRef((props, ref) => {
    const { onOpenOrder } = props;
    const { dictionary } = useContext(LanguageContext);
    const t = (key, fallback, vars) => translate(dictionary, key, fallback, vars);
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    // { count, orders: [new order rows, newest first], kind, currency } while the popup is open.
    const [alertInfo, setAlertInfo] = useState(null);
    const soundRef = useRef(null);
    const timeoutRef = useRef(null);
    const appState = useRef(AppState.currentState);
    const isSoundPlaying = useRef(false);
    const isAlertVisible = useRef(false);

    useEffect(() => {
        const subscription = AppState.addEventListener('change', nextAppState => {
            if (appState.current.match(/inactive|background/) && nextAppState === 'active') {
                onStopPlaySound();
                isAlertVisible.current = false;
                setAlertInfo(null);
            }
            appState.current = nextAppState;
        });

        return () => {
            subscription.remove();
            onStopPlaySound();
        };
    }, []);

    const clearStopTimeout = () => {
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
            timeoutRef.current = null;
        }
    };

    // A player made with createAudioPlayer is never released on its own.
    const releasePlayer = () => {
        const player = soundRef.current;
        soundRef.current = null;
        if (player) {
            player.pause();
            player.remove();
        }
    };

    const onStopPlaySound = async () => {
        try {
            clearStopTimeout();
            releasePlayer();
            isSoundPlaying.current = false;
            console.log('🔈 Notification sound stopped and unloaded');
        } catch (error) {
            isSoundPlaying.current = false;
            console.log('Audio stop error (suppressed):', error);
            Sentry.captureException(error);
        }
    };

    const onPlaySound = async (repeat = false, selectedSound = '1', volume = 1.0) => {
        try {
            if (isSoundPlaying.current) {
                console.log('🔈 Sound already playing, skipping new sound');
                return;
            }

            await onStopPlaySound();

            const music = getNotificationSound(selectedSound);
            const player = createAudioPlayer(music.source);
            player.loop = repeat;
            player.volume = volume;
            soundRef.current = player;
            isSoundPlaying.current = true;

            player.addListener('playbackStatusUpdate', status => {
                if (status.didJustFinish && !repeat) {
                    isSoundPlaying.current = false;
                    clearStopTimeout();
                    console.log('🔈 Sound playback finished naturally');
                }
            });
            player.play();

            // Non-looping sounds still get a safety timeout
            if (!repeat) {
                timeoutRef.current = setTimeout(async () => {
                    await onStopPlaySound();
                    console.log('🔈 Sound stopped due to timeout');
                }, 10000);
            }

            console.log('🔈 Playing notification sound:', music.title, repeat ? '(looping)' : '');
        } catch (error) {
            isSoundPlaying.current = false;
            console.log('Audio play error (suppressed):', error);
            Sentry.captureException(error);
        }
    };

    const loadAndPlaySavedMusic = async (forceRepeat = false) => {
        try {
            const savedMusicId = await AsyncStorage.getItem('selectedMusicId');
            const savedRepeat = (await AsyncStorage.getItem('repeatSound')) === 'true';
            const repeat = forceRepeat || savedRepeat;
            const volume = parseFloat(await AsyncStorage.getItem('soundVolume')) || 1.0;
            await onPlaySound(repeat, savedMusicId || DEFAULT_SOUND_ID, volume);
        } catch (error) {
            console.log('Error loading saved music:', error);
            Sentry.captureException(error);
            await onPlaySound(forceRepeat, DEFAULT_SOUND_ID, 1.0);
        }
    };

    /**
     * New order(s) arrived: loop the order sound and show the new-order popup.
     * info (optional): { orders: [new order rows], kind: "online" | "qr", currency }.
     * While the popup is open, further calls add to its count instead of stacking.
     */
    const orderReceived = async (info = {}) => {
        // Always loop until the popup is closed
        await loadAndPlaySavedMusic(true);

        const incoming = Array.isArray(info.orders) ? info.orders : [];

        setAlertInfo((prev) => {
            // Newest first, each order once (a poll can report an order again).
            const byId = new Map();
            [...incoming].reverse().forEach((o) => o?.id != null && byId.set(String(o.id), o));
            (prev?.orders || []).forEach((o) => !byId.has(String(o.id)) && byId.set(String(o.id), o));
            const orders = [...byId.values()].sort((a, b) => Number(b.id) - Number(a.id));
            // A call without order rows (e.g. a push) still counts as one more order.
            const known = new Set((prev?.orders || []).map((o) => String(o.id)));
            const added = incoming.length ? incoming.filter((o) => !known.has(String(o?.id))).length : 1;
            const count = Math.max(orders.length, (prev?.count || 0) + added);
            return {
                count,
                orders,
                kind: info.kind || prev?.kind || 'online',
                currency: info.currency ?? prev?.currency ?? '',
            };
        });
        isAlertVisible.current = true;
    };

    const dismissAlert = async () => {
        isAlertVisible.current = false;
        setAlertInfo(null);
        await onStopPlaySound();
        console.log('🔈 Stopped sound on alert dismissal');
    };

    // Tap on an order (or "View all"): close the popup, stop the sound, go to the order(s).
    const openFromAlert = (orderId) => {
        const newIds = (alertInfo?.orders || []).map((o) => o.id);
        dismissAlert();
        onOpenOrder?.({ orderId: orderId ?? null, newIds });
    };

    useImperativeHandle(ref, () => ({
        playSound: async (options = {}) => {
            const { repeat = false, selectedSound = '1', volume = 1.0 } = options;
            await onPlaySound(repeat, selectedSound, volume);
        },
        stopSound: async () => {
            await onStopPlaySound();
        },
        orderReceived,
    }));

    const isQr = alertInfo?.kind === 'qr';
    const alertOrders = alertInfo?.orders || [];
    const count = Math.max(alertInfo?.count || 0, alertOrders.length);
    const single = alertOrders.length === 1 && count === 1 ? alertOrders[0] : null;
    const money = (o) => (o?.total_cost != null
        ? `${o.total_cost}${alertInfo?.currency ? ` ${alertInfo.currency}` : ''}`
        : null);
    const clockOf = (o) => {
        const d = parseOrderDate(o?.created_at);
        return d ? `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : null;
    };
    const describe = (o) => ({
        id: o.id,
        total: money(o),
        time: clockOf(o),
        type: orderTypeChip(o, { isQr, t, dictionary: dictionary || {} }),
        pay: orderPayPill(o, { isQr, t }),
    });
    const rows = alertOrders.map(describe);
    // Show about four rows, scroll for the rest.
    const listMaxHeight = 4 * 84;

    const Pills = ({ row, small = false }) => (
        <View style={[styles.pills, small && styles.pillsLeft]}>
            <View style={[styles.pill, styles.typePill, { backgroundColor: row.type.colors.bg }]}>
                <MaterialCommunityIcons name={row.type.icon} size={small ? 15 : 17} color={row.type.colors.fg} />
                <Text style={[styles.pillText, { color: row.type.colors.fg }]} numberOfLines={1}>{row.type.text}</Text>
            </View>
            <View style={[styles.pill, { backgroundColor: row.pay.bg }]}>
                <MaterialCommunityIcons name={row.pay.icon} size={15} color={row.pay.fg} />
                <Text style={[styles.pillText, { color: row.pay.fg }]} numberOfLines={1}>{row.pay.text}</Text>
            </View>
        </View>
    );

    return (
        <View>
            <Modal visible={!!alertInfo} transparent animationType="fade" onRequestClose={dismissAlert}>
                <View style={[styles.overlay, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
                    <View
                        style={[styles.card, { width: Math.min(width - 32, 420) }]}
                        accessibilityViewIsModal
                        accessibilityLiveRegion="assertive"
                    >
                        <View style={styles.iconRing}>
                            <View style={styles.iconCircle}>
                                <MaterialCommunityIcons name="bell-ring-outline" size={36} color={ACCEPT_GREEN} />
                            </View>
                        </View>

                        <Text style={styles.title} accessibilityRole="header">
                            {count > 1
                                ? t('orders.newOrdersTitle', '{n} new orders', { n: count })
                                : t('orders.newOrderTitle', 'New order')}
                        </Text>
                        <View style={[styles.channel, isQr ? styles.channelQr : styles.channelOnline]}>
                            <MaterialCommunityIcons
                                name={isQr ? 'qrcode' : 'web'}
                                size={14}
                                color={isQr ? C.amberText : '#1f4f7a'}
                            />
                            <Text style={[styles.channelText, { color: isQr ? C.amberText : '#1f4f7a' }]}>
                                {isQr ? t('orders.channelQrOrder', 'QR order') : t('orders.channelOnlineOrder', 'Online order')}
                            </Text>
                        </View>

                        {/* One order: the order itself, tappable. */}
                        {!!single && (() => {
                            const row = describe(single);
                            return (
                                <Pressable
                                    style={({ pressed }) => [styles.summary, pressed && styles.pressed]}
                                    onPress={() => openFromAlert(row.id)}
                                    accessibilityRole="button"
                                    accessibilityLabel={t('orders.openOrder', 'Open order #{id}', { id: row.id })}
                                >
                                    <Text style={styles.summaryText} numberOfLines={1}>
                                        {[`#${row.id}`, row.total].filter(Boolean).join(' · ')}
                                    </Text>
                                    <Pills row={row} />
                                </Pressable>
                            );
                        })()}

                        {/* Several orders: one row each, newest first; tap a row to open that order. */}
                        {!single && rows.length > 0 && (
                            <View style={styles.listBlock}>
                                <Text style={styles.listHint}>{t('orders.tapToOpen', 'Tap an order to open it')}</Text>
                                <ScrollView
                                    style={[styles.list, { maxHeight: listMaxHeight }]}
                                    contentContainerStyle={styles.listContent}
                                    nestedScrollEnabled
                                >
                                    {rows.map((row) => (
                                        <Pressable
                                            key={String(row.id)}
                                            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                                            onPress={() => openFromAlert(row.id)}
                                            accessibilityRole="button"
                                            accessibilityLabel={t('orders.openOrder', 'Open order #{id}', { id: row.id })}
                                        >
                                            <View style={styles.rowMain}>
                                                <View style={styles.rowTop}>
                                                    <Text style={styles.rowId}>#{row.id}</Text>
                                                    {!!row.time && (
                                                        <View style={styles.rowTime}>
                                                            <MaterialCommunityIcons name="history" size={14} color={C.textMuted} />
                                                            <Text style={styles.rowTimeText}>{row.time}</Text>
                                                        </View>
                                                    )}
                                                    <View style={styles.flex1} />
                                                    {!!row.total && <Text style={styles.rowTotal}>{row.total}</Text>}
                                                </View>
                                                <Pills row={row} small />
                                            </View>
                                            <MaterialCommunityIcons name="chevron-right" size={24} color={C.textMuted} />
                                        </Pressable>
                                    ))}
                                </ScrollView>
                            </View>
                        )}

                        <View style={styles.soundNote}>
                            <MaterialCommunityIcons name="volume-high" size={16} color={C.textMuted} />
                            <Text style={styles.soundNoteText}>
                                {t('orders.soundUntilOpened', 'The sound stops when you open the orders.')}
                            </Text>
                        </View>

                        <Button
                            mode="contained"
                            buttonColor={ACCEPT_GREEN}
                            textColor="#fff"
                            icon="arrow-right"
                            contentStyle={styles.buttonContent}
                            labelStyle={styles.buttonLabel}
                            style={styles.button}
                            onPress={() => openFromAlert(single ? single.id : null)}
                        >
                            {single
                                ? t('orders.openOrder', 'Open order #{id}', { id: single.id })
                                : count > 1
                                    ? t('orders.viewAllNew', 'View all new orders')
                                    : t('orders.viewOrder', 'View order')}
                        </Button>
                    </View>
                </View>
            </Modal>
        </View>
    );
});

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        backgroundColor: 'rgba(0, 0, 0, 0.55)',
    },
    card: {
        alignItems: 'center',
        gap: 12,
        paddingTop: 28,
        paddingHorizontal: 24,
        paddingBottom: 24,
        borderRadius: 20,
        backgroundColor: '#fff',
        elevation: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.2,
        shadowRadius: 24,
    },
    iconRing: {
        width: 92,
        height: 92,
        borderRadius: 46,
        backgroundColor: '#f1f9f4',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 4,
    },
    iconCircle: {
        width: 68,
        height: 68,
        borderRadius: 34,
        backgroundColor: C.greenBg,
        alignItems: 'center',
        justifyContent: 'center',
    },
    title: {
        fontSize: 24,
        lineHeight: 30,
        fontWeight: '700',
        color: '#000',
        textAlign: 'center',
    },
    channel: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        height: 26,
        paddingHorizontal: 10,
        borderRadius: 13,
    },
    channelOnline: {
        backgroundColor: C.chipBg,
    },
    channelQr: {
        backgroundColor: C.amberBg,
    },
    channelText: {
        fontSize: 13,
        fontWeight: '600',
    },
    pressed: {
        opacity: 0.7,
    },
    flex1: {
        flex: 1,
    },
    pillsLeft: {
        justifyContent: 'flex-start',
    },
    listBlock: {
        alignSelf: 'stretch',
        gap: 6,
    },
    listHint: {
        fontSize: 13,
        fontWeight: '600',
        color: C.textMuted,
        textAlign: 'center',
    },
    list: {
        alignSelf: 'stretch',
        flexGrow: 0,
    },
    listContent: {
        gap: 8,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 72,
        paddingVertical: 10,
        paddingLeft: 14,
        paddingRight: 8,
        borderRadius: 12,
        backgroundColor: C.screen,
    },
    rowMain: {
        flex: 1,
        gap: 6,
    },
    rowTop: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    rowId: {
        fontSize: 17,
        lineHeight: 22,
        fontWeight: '700',
        color: C.text,
    },
    rowTime: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
    },
    rowTimeText: {
        fontSize: 13,
        lineHeight: 18,
        color: C.textMuted,
    },
    rowTotal: {
        fontSize: 15,
        lineHeight: 20,
        fontWeight: '700',
        color: C.text,
    },
    summary: {
        alignSelf: 'stretch',
        alignItems: 'center',
        gap: 8,
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 12,
        backgroundColor: C.screen,
    },
    summaryLabel: {
        fontSize: 12,
        fontWeight: '600',
        color: C.textMuted,
    },
    summaryText: {
        fontSize: 17,
        fontWeight: '600',
        color: C.text,
        textAlign: 'center',
    },
    pills: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 6,
    },
    pill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        minHeight: 26,
        paddingVertical: 3,
        paddingHorizontal: 10,
        borderRadius: 13,
        maxWidth: '100%',
    },
    typePill: {
        minHeight: 28,
        flexShrink: 0,
        borderRadius: 14,
        gap: 6,
    },
    pillText: {
        flexShrink: 1,
        fontSize: 13,
        lineHeight: 18,
        fontWeight: '600',
    },
    soundNote: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    soundNoteText: {
        flexShrink: 1,
        fontSize: 13,
        color: C.textMuted,
        textAlign: 'center',
    },
    button: {
        alignSelf: 'stretch',
        marginTop: 4,
        borderRadius: 14,
    },
    buttonContent: {
        minHeight: 56,
        paddingVertical: 4,
        flexDirection: 'row-reverse',
    },
    buttonLabel: {
        fontSize: 17,
        lineHeight: 26,
        fontWeight: '700',
        marginVertical: 0,
        paddingVertical: 2,
    },
});

export default NotificationSound;
