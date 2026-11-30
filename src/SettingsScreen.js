// screens/SettingsScreen.js
import React, { useState, useEffect, useContext, useRef, useCallback, useMemo } from 'react';
import {
    StyleSheet,
    View,
    ScrollView,
    Pressable,
    Modal,
    ActivityIndicator,
    useWindowDimensions,
} from 'react-native';
import { Text, Switch, Button } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { LanguageContext } from "./components/Language";
import { AuthContext } from "./context/AuthProvider";
import axiosInstance from "./apiConfig/apiRequests";
import eventEmitter from "./utils/EventEmitter";
import { languageOptions, languageList } from "./components/languages";
import { isSupportedLanguage } from "./helpers/languageSelection";
import useBranchToggle, { getBranchDisplayName } from "./hooks/useBranchToggle";
import LanguageDropdown from "./components/generate/LanguageDropdown";
import { productColors as C, translate } from "./components/products/productsUi";
import { useHideReject, setHideReject } from './utils/rejectButtonSetting';

const appVersion = Application.nativeApplicationVersion || Constants.expoConfig?.version || '';

/** Icon tile in front of a settings row. */
const RowIcon = ({ name, bg, fg }) => (
    <View style={[styles.rowIcon, { backgroundColor: bg }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <MaterialCommunityIcons name={name} size={20} color={fg} />
    </View>
);

/** Bottom sheet on a phone, centred card on a tablet. */
const Sheet = ({ visible, onClose, children, closeLabel }) => {
    const { width } = useWindowDimensions();
    const isWide = width >= 600;
    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
            <Pressable
                style={[styles.overlay, isWide && styles.overlayWide]}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={closeLabel}
            >
                <Pressable style={[styles.sheet, isWide && styles.sheetWide]} onPress={() => {}} accessibilityViewIsModal>
                    {!isWide && <View style={styles.handle} />}
                    {children}
                </Pressable>
            </Pressable>
        </Modal>
    );
};

const SettingsScreen = ({ navigation }) => {
    const {
        domain,
        user,
        branchName,
        deliveronEnabled,
        setDeliveronEnabled,
        logout,
    } = useContext(AuthContext);
    const { dictionary, userLanguage, userLanguageChange, languages: domainLanguages } = useContext(LanguageContext);
    const t = useCallback((key, fallback, vars) => translate(dictionary, key, fallback, vars), [dictionary]);
    const { toggleBranch, loading: branchLoading, branchEnabled } = useBranchToggle();

    const [postponeOrderShow, setPostponeOrderShow] = useState(false);
    const hideReject = useHideReject();
    const [postponeOrderLoaded, setPostponeOrderLoaded] = useState(false);
    const [musicTitle, setMusicTitle] = useState('');
    const [modalVisible, setModalVisible] = useState(false);
    const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
    const [togglingDeliveron, setTogglingDeliveron] = useState(false);
    const togglingDeliveronRef = useRef(false);

    const deliveronUrl = domain ? `https://${domain}/api/v1/admin/deliveronActivity` : '';

    const loadMusicTitle = async () => {
        try {
            const title = await AsyncStorage.getItem('selectedMusicTitle');
            setMusicTitle(title || 'Plucky');
        } catch (error) {
            console.log('Error loading music title:', error);
        }
    };

    // The domain's languages the app has translations for; the bundled list
    // until the domain's list has loaded.
    const languages = useMemo(() => {
        const options = (Array.isArray(domainLanguages) ? domainLanguages : [])
            .filter((lang) => isSupportedLanguage(String(lang?.lang ?? '').toLowerCase()))
            .map((lang) => {
                const code = lang.lang.toLowerCase();
                return { label: lang.name || languageList[code], value: code };
            });
        return options.length > 0 ? options : languageOptions;
    }, [domainLanguages]);

    useEffect(() => {
        let active = true;
        const loadPostponeOrder = async () => {
            try {
                const storedValue = await AsyncStorage.getItem('postponeOrderShow');
                if (!active) return;
                if (storedValue !== null) {
                    setPostponeOrderShow(JSON.parse(storedValue));
                }
            } catch (error) {
                console.error('Failed to load stored value', error);
            } finally {
                if (active) setPostponeOrderLoaded(true);
            }
        };

        loadPostponeOrder();
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        // Don't persist the initial default `false` before AsyncStorage has loaded
        if (!postponeOrderLoaded) return;

        const savePostponeOrder = async () => {
            try {
                await AsyncStorage.setItem('postponeOrderShow', JSON.stringify(postponeOrderShow));
            } catch (error) {
                console.error('Failed to save value', error);
            }
        };

        savePostponeOrder();
    }, [postponeOrderShow, postponeOrderLoaded]);

    useEffect(() => {
        loadMusicTitle();

        const unsubscribe = navigation.addListener('focus', () => {
            loadMusicTitle();
        });

        return unsubscribe;
    }, [navigation]);

    const togglePostponeOrder = () => {
        setPostponeOrderShow((prev) => !prev);
    };

    const showDeliveronToast = (type, title, subtitle = '') => {
        eventEmitter.emit('showToast', {
            type,
            title,
            subtitle,
            duration: 4500,
        });
    };

    // Turning Deliveron off asks first; turning it on doesn't.
    const toggleDeliveron = () => {
        if (togglingDeliveronRef.current || togglingDeliveron || !deliveronUrl) return;

        if (deliveronEnabled) {
            setModalVisible(true);
        } else {
            handleConfirmToggle(true);
        }
    };

    const handleConfirmToggle = async (newValue) => {
        // Guard before closing the modal so a busy/missing-URL state does not
        // dismiss the confirmation without sending the disable request.
        // Ref blocks concurrent callers before React re-renders togglingDeliveron.
        if (togglingDeliveronRef.current || togglingDeliveron || !deliveronUrl) {
            return;
        }

        togglingDeliveronRef.current = true;
        setModalVisible(false);
        setTogglingDeliveron(true);

        try {
            const response = await axiosInstance.post(deliveronUrl, {
                enabled: newValue,
            });

            const payload = response?.data?.data ?? response?.data;
            const errorCode =
              typeof payload?.error === 'string'
                ? payload.error
                : payload?.error?.code;
            if (
              newValue &&
              (errorCode === 'DELIVERON_NOT_INTEGRATED' || payload?.integrated === false)
            ) {
                setDeliveronEnabled(false);
                showDeliveronToast(
                    'failed',
                    dictionary['dv.needIntegration'] || 'Deliveron integration required',
                    dictionary['dv.needIntegrationHint'] || 'Connect Deliveron in the admin panel, then try again.'
                );
                return;
            }

            if (typeof payload?.enabled === 'boolean') {
                setDeliveronEnabled(payload.enabled);
            } else if (errorCode || payload?.integrated === false) {
                // Ambiguous success payload: keep prior UI state rather than guessing.
                showDeliveronToast(
                    'failed',
                    dictionary['general.alerts'] || 'Alert',
                    dictionary['errors.generic'] || 'Something went wrong. Please try again.'
                );
            } else {
                setDeliveronEnabled(Boolean(newValue));
            }
        } catch (error) {
            // Axios interceptor replaces the raw error with a formatted object.
            const statusCode = error?.statusCode || error?.response?.status || error?.originalError?.response?.status;
            const errorPayload = error?.data || error?.response?.data || error?.originalError?.response?.data;
            const code =
                error?.code ||
                (typeof errorPayload?.error === 'string' ? errorPayload.error : errorPayload?.error?.code) ||
                error?.type;
            const integrated = errorPayload?.integrated;

            if (__DEV__) {
                console.log('[Deliveron toggle] caught error', {
                    statusCode,
                    code,
                    integrated,
                    type: error?.type,
                    message: error?.message,
                    data: errorPayload,
                });
            }

            const isMissingIntegration =
                newValue &&
                (code === 'DELIVERON_NOT_INTEGRATED' ||
                    integrated === false ||
                    statusCode === 422);

            if (isMissingIntegration) {
                showDeliveronToast(
                    'failed',
                    dictionary['dv.needIntegration'] || 'Deliveron integration required',
                    dictionary['dv.needIntegrationHint'] || 'Connect Deliveron in the admin panel, then try again.'
                );
            } else {
                console.error("Error toggling deliveron:", error);
                showDeliveronToast(
                    'failed',
                    dictionary['general.alerts'] || 'Alert',
                    dictionary['errors.generic'] || 'Something went wrong. Please try again.'
                );
            }
        } finally {
            togglingDeliveronRef.current = false;
            setTogglingDeliveron(false);
        }
    };

    const chooseLanguage = (value) => {
        if (value && value !== userLanguage) {
            userLanguageChange(value);
        }
    };

    const currentLanguage = languages.find((lang) => lang.value === userLanguage)?.label ?? userLanguage ?? '';
    const branchTitle = getBranchDisplayName(branchName, userLanguage);
    const username = user?.username || '';
    const cancelLabel = dictionary['cancel'] || 'Cancel';

    return (
        <View style={styles.screen}>
            <ScrollView contentContainerStyle={styles.content}>

                <View style={styles.card}>
                    <View style={styles.branchHeader}>
                        <RowIcon name="storefront-outline" bg={C.chipBg} fg={C.darkBlue} />
                        <View style={styles.flexText}>
                            {!!branchTitle && <Text style={styles.branchName} numberOfLines={2}>{branchTitle}</Text>}
                            {!!domain && <Text style={styles.muted}>{domain}</Text>}
                        </View>
                    </View>
                    <Pressable
                        onPress={toggleBranch}
                        disabled={branchLoading}
                        accessibilityRole="switch"
                        accessibilityState={{ checked: branchEnabled, busy: branchLoading }}
                        style={[styles.branchStatus, { backgroundColor: branchEnabled ? C.greenBg : C.redBg }]}
                    >
                        <View style={[styles.statusDot, { backgroundColor: branchEnabled ? C.green : C.redText }]} />
                        <View style={styles.flexText}>
                            <Text style={[styles.rowTitle, { color: branchEnabled ? C.greenText : C.redText }]}>
                                {branchEnabled
                                    ? t('st.acceptingOrders', 'Accepting orders')
                                    : t('st.temporarilyClosed', 'Temporarily closed')}
                            </Text>
                            <Text style={styles.muted}>
                                {branchEnabled
                                    ? t('st.acceptingHint', 'Customers can order now')
                                    : t('st.closedHint', 'New orders are paused')}
                            </Text>
                        </View>
                        {branchLoading
                            ? <ActivityIndicator color={C.textMuted} style={styles.switchSpinner} />
                            : <View pointerEvents="none"><Switch value={branchEnabled} color={C.green} /></View>}
                    </Pressable>
                </View>

                <Text style={styles.sectionTitle}>{t('st.sectionOrders', 'Orders').toUpperCase()}</Text>
                <View style={styles.card}>
                    <Pressable
                        onPress={toggleDeliveron}
                        disabled={togglingDeliveron || !deliveronUrl}
                        accessibilityRole="switch"
                        accessibilityState={{ checked: !!deliveronEnabled, busy: togglingDeliveron }}
                        style={({ pressed }) => [styles.row, styles.rowDivider, pressed && styles.pressed]}
                    >
                        <RowIcon name="truck-delivery-outline" bg="#fdeee3" fg="#a14a17" />
                        <View style={styles.flexText}>
                            <Text style={styles.rowTitle}>{dictionary['dv.deliveron'] || 'Deliveron'}</Text>
                            <Text style={styles.muted}>
                                {deliveronEnabled
                                    ? t('st.deliveronOnHint', 'Couriers deliver your online orders')
                                    : t('st.deliveronOffHint', 'Off — you deliver orders yourself')}
                            </Text>
                        </View>
                        {togglingDeliveron
                            ? <ActivityIndicator color={C.textMuted} style={styles.switchSpinner} />
                            : <View pointerEvents="none"><Switch value={!!deliveronEnabled} color={C.green} /></View>}
                    </Pressable>
                    <Pressable
                        onPress={togglePostponeOrder}
                        accessibilityRole="switch"
                        accessibilityState={{ checked: postponeOrderShow }}
                        style={({ pressed }) => [styles.row, styles.rowDivider, pressed && styles.pressed]}
                    >
                        <RowIcon name="calendar-clock" bg="#f1e9fb" fg="#6b3fa0" />
                        <View style={styles.flexText}>
                            <Text style={styles.rowTitle}>{dictionary['st.postponeOrder'] || 'Planned orders'}</Text>
                            <Text style={styles.muted}>{t('st.plannedHint', 'Show the Planned tab for scheduled orders')}</Text>
                        </View>
                        <View pointerEvents="none"><Switch value={postponeOrderShow} color={C.green} /></View>
                    </Pressable>
                    <Pressable
                        onPress={() => setHideReject(!hideReject)}
                        accessibilityRole="switch"
                        accessibilityState={{ checked: hideReject }}
                        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                    >
                        <RowIcon name="close-octagon-outline" bg={C.redBg} fg={C.redText} />
                        <View style={styles.flexText}>
                            <Text style={styles.rowTitle}>{t('st.hideReject', 'Hide the Reject button')}</Text>
                            <Text style={styles.muted}>{t('st.hideRejectHint', 'Orders are rejected only from the admin panel')}</Text>
                        </View>
                        <View pointerEvents="none"><Switch value={hideReject} color={C.green} /></View>
                    </Pressable>
                </View>

                <Text style={styles.sectionTitle}>{t('st.sectionApp', 'Notifications & app').toUpperCase()}</Text>
                <View style={styles.card}>
                    <Pressable
                        onPress={() => navigation.navigate('MusicList')}
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.row, styles.rowDivider, pressed && styles.pressed]}
                    >
                        <RowIcon name="bell-ring-outline" bg={C.redBg} fg={C.redText} />
                        <Text style={[styles.rowTitle, styles.flexText]}>{dictionary['sound'] || 'Notification sound'}</Text>
                        <Text style={styles.rowValue} numberOfLines={1}>{musicTitle}</Text>
                        <MaterialCommunityIcons name="chevron-right" size={22} color={C.grey} />
                    </Pressable>
                    <Pressable
                        onPress={() => setLanguageMenuOpen(true)}
                        accessibilityRole="button"
                        accessibilityLabel={`${t('st.language', 'Language')}: ${currentLanguage}`}
                        accessibilityState={{ expanded: languageMenuOpen }}
                        style={({ pressed }) => [styles.row, appVersion ? styles.rowDivider : null, pressed && styles.pressed]}
                    >
                        <RowIcon name="web" bg={C.chipBg} fg={C.linkBlue} />
                        <Text style={[styles.rowTitle, styles.flexText]}>{t('st.language', 'Language')}</Text>
                        <LanguageDropdown
                            open={languageMenuOpen}
                            onOpenChange={setLanguageMenuOpen}
                            languages={languages}
                            value={userLanguage}
                            onSelect={chooseLanguage}
                        >
                            {({ open }) => (
                                <View style={[styles.languagePill, open && styles.languagePillOpen]}>
                                    <Text style={styles.languagePillText} numberOfLines={1}>{currentLanguage}</Text>
                                    <MaterialCommunityIcons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.textMuted} />
                                </View>
                            )}
                        </LanguageDropdown>
                    </Pressable>
                    {!!appVersion && (
                        <View style={styles.row}>
                            <RowIcon name="cellphone" bg={C.greenBg} fg={C.greenText} />
                            <Text style={[styles.rowTitle, styles.flexText]}>{t('st.appVersion', 'App version')}</Text>
                            <Text style={styles.rowValue}>{appVersion}</Text>
                        </View>
                    )}
                </View>

                <Text style={styles.sectionTitle}>{t('st.sectionAccount', 'Account').toUpperCase()}</Text>
                <View style={styles.card}>
                    <View style={[styles.row, styles.rowDivider]}>
                        <View style={styles.avatar} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                            <Text style={styles.avatarText}>{(username || domain || '?').charAt(0).toUpperCase()}</Text>
                        </View>
                        <View style={styles.flexText}>
                            {!!username && <Text style={styles.rowTitle} numberOfLines={1}>{username}</Text>}
                            {!!domain && (
                                <Text style={styles.muted} numberOfLines={1}>
                                    {t('st.signedInOn', 'Signed in on {domain}', { domain })}
                                </Text>
                            )}
                        </View>
                    </View>
                    <Pressable
                        onPress={() => logout()}
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                    >
                        <View style={styles.logoutIcon}>
                            <MaterialCommunityIcons name="logout" size={20} color={C.redText} />
                        </View>
                        <Text style={[styles.rowTitle, styles.logoutText]}>{dictionary.logout || 'Log out'}</Text>
                    </Pressable>
                </View>
            </ScrollView>

            <Sheet visible={modalVisible} onClose={() => setModalVisible(false)} closeLabel={cancelLabel}>
                <View style={styles.sheetIcon}>
                    <MaterialCommunityIcons name="truck-delivery-outline" size={26} color={C.amberText} />
                </View>
                <Text style={styles.sheetTitle} accessibilityRole="header">
                    {t('st.deliveronOffTitle', 'Turn off Deliveron?')}
                </Text>
                <Text style={styles.sheetBody}>
                    {t('st.deliveronOffBody', 'Couriers won’t be booked for new orders. You’ll need to deliver orders yourself until you turn it back on.')}
                </Text>
                <View style={styles.sheetActions}>
                    <Button
                        mode="outlined"
                        textColor={C.text}
                        style={[styles.sheetButton, { borderColor: C.border }]}
                        contentStyle={styles.sheetButtonContent}
                        labelStyle={styles.sheetButtonLabel}
                        onPress={() => setModalVisible(false)}
                    >
                        {t('st.keepOn', 'Keep on')}
                    </Button>
                    <Button
                        mode="contained"
                        buttonColor={C.redText}
                        style={styles.sheetButton}
                        contentStyle={styles.sheetButtonContent}
                        labelStyle={styles.sheetButtonLabel}
                        onPress={() => handleConfirmToggle(false)}
                    >
                        {t('prod.turnOff', 'Turn off')}
                    </Button>
                </View>
            </Sheet>

        </View>
    );
};

const styles = StyleSheet.create({
    screen: {
        flex: 1,
        backgroundColor: C.screen,
    },
    content: {
        padding: 12,
        paddingBottom: 32,
        gap: 8,
    },
    card: {
        backgroundColor: C.card,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: C.cardBorder,
        overflow: 'hidden',
    },
    branchHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 14,
        paddingBottom: 12,
    },
    branchName: {
        fontSize: 17,
        fontWeight: '700',
        color: C.text,
    },
    branchStatus: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginHorizontal: 14,
        marginBottom: 14,
        paddingVertical: 8,
        paddingLeft: 12,
        paddingRight: 6,
        borderRadius: 12,
        minHeight: 56,
    },
    statusDot: {
        width: 10,
        height: 10,
        borderRadius: 5,
    },
    sectionTitle: {
        marginTop: 12,
        marginHorizontal: 4,
        fontSize: 13,
        fontWeight: '600',
        letterSpacing: 0.3,
        color: C.textMuted,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 60,
        paddingVertical: 10,
        paddingLeft: 14,
        paddingRight: 10,
    },
    rowDivider: {
        borderBottomWidth: 1,
        borderBottomColor: C.dividerSoft,
    },
    rowIcon: {
        width: 36,
        height: 36,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    flexText: {
        flex: 1,
        gap: 2,
    },
    rowTitle: {
        fontSize: 15,
        fontWeight: '600',
        color: C.text,
    },
    languagePill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        maxWidth: 180,
        height: 36,
        paddingLeft: 12,
        paddingRight: 6,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: C.border,
    },
    languagePillOpen: {
        borderColor: C.linkBlue,
    },
    languagePillText: {
        flexShrink: 1,
        fontSize: 14,
        fontWeight: '600',
        color: C.text,
    },
    rowValue: {
        maxWidth: '40%',
        fontSize: 14,
        color: C.textMuted,
    },
    muted: {
        fontSize: 13,
        lineHeight: 18,
        color: C.textMuted,
    },
    switchSpinner: {
        width: 52,
    },
    pressed: {
        opacity: 0.7,
    },
    avatar: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: C.linkBlue,
        alignItems: 'center',
        justifyContent: 'center',
    },
    avatarText: {
        color: '#fff',
        fontSize: 15,
        fontWeight: '700',
    },
    logoutIcon: {
        width: 36,
        alignItems: 'center',
    },
    logoutText: {
        color: C.redText,
    },
    overlay: {
        flex: 1,
        backgroundColor: 'rgba(20, 24, 31, 0.45)',
        justifyContent: 'flex-end',
    },
    overlayWide: {
        justifyContent: 'center',
        alignItems: 'center',
        padding: 24,
    },
    sheet: {
        backgroundColor: '#fff',
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        paddingHorizontal: 20,
        paddingTop: 8,
        paddingBottom: 28,
        gap: 12,
    },
    sheetWide: {
        width: 480,
        borderRadius: 24,
        paddingTop: 20,
    },
    handle: {
        alignSelf: 'center',
        width: 40,
        height: 4,
        borderRadius: 2,
        backgroundColor: C.border,
        marginTop: 4,
        marginBottom: 4,
    },
    sheetIcon: {
        width: 52,
        height: 52,
        borderRadius: 16,
        backgroundColor: C.amberBg,
        alignItems: 'center',
        justifyContent: 'center',
    },
    sheetTitle: {
        fontSize: 20,
        fontWeight: '700',
        color: C.text,
    },
    sheetBody: {
        fontSize: 15,
        lineHeight: 22,
        color: C.textMuted,
    },
    sheetActions: {
        flexDirection: 'row',
        gap: 10,
        marginTop: 4,
    },
    sheetButton: {
        flex: 1,
        borderRadius: 14,
    },
    sheetButtonContent: {
        height: 52,
    },
    sheetButtonLabel: {
        fontSize: 16,
        fontWeight: '700',
    },
});

export default SettingsScreen;
