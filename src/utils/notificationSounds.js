import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Order alert sounds. Each one is used in two places:
 *  - in-app playback (expo-audio) through `source`;
 *  - push notifications while the app is closed. Those can only use sounds
 *    bundled into the native build (app.json, expo-notifications `sounds`),
 *    named by `file`. On Android a channel's sound can never change after it
 *    is created, so every sound has its own channel and the backend sends each
 *    device's push to the channel of the sound it picked.
 *
 * `file` must stay lowercase letters, digits and underscores (Android raw
 * resource names) and be listed in app.json. Plucky keeps the original
 * `kovzyOrders` channel, which is also the default channel in app.json, so
 * older backends that send no channel still ring with it.
 */
export const NOTIFICATION_SOUNDS = [
    { id: '1', title: 'Plucky', file: 'plucky.mp3', channelId: 'kovzyOrders', source: require('../assets/audio/plucky.mp3') },
    { id: '2', title: 'Order', file: 'order.mp3', channelId: 'kovzyOrders_order', source: require('../assets/audio/order.mp3') },
    { id: '3', title: 'Definite', file: 'definite.mp3', channelId: 'kovzyOrders_definite', source: require('../assets/audio/definite.mp3') },
    { id: '4', title: 'Joyous chime', file: 'joyous_chime.mp3', channelId: 'kovzyOrders_joyous_chime', source: require('../assets/audio/joyous_chime.mp3') },
    { id: '5', title: 'Light hearted tone', file: 'light_hearted.mp3', channelId: 'kovzyOrders_light_hearted', source: require('../assets/audio/light_hearted.mp3') },
    { id: '6', title: 'Notification pretty good', file: 'pretty_good.mp3', channelId: 'kovzyOrders_pretty_good', source: require('../assets/audio/pretty_good.mp3') },
    { id: '7', title: 'Pristine', file: 'pristine.mp3', channelId: 'kovzyOrders_pristine', source: require('../assets/audio/pristine.mp3') },
    { id: '8', title: 'Relax tone', file: 'relax.mp3', channelId: 'kovzyOrders_relax', source: require('../assets/audio/relax.mp3') },
];

export const DEFAULT_SOUND_ID = '1';

export const getNotificationSound = (id) =>
    NOTIFICATION_SOUNDS.find((sound) => sound.id === id) || NOTIFICATION_SOUNDS[0];

export const getSelectedNotificationSound = async () => {
    try {
        return getNotificationSound(await AsyncStorage.getItem('selectedMusicId'));
    } catch {
        return getNotificationSound(DEFAULT_SOUND_ID);
    }
};
