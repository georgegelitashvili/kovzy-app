import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import * as Application from 'expo-application';
import axiosInstance from '../apiConfig/apiRequests';
import eventEmitter from './EventEmitter';
import { ORDERS_REFRESH_EVENT } from '../hooks/useOrderPolling';
import { NOTIFICATION_SOUNDS, getSelectedNotificationSound } from './notificationSounds';
import { appAlert } from "./appAlert";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    priority: Notifications.AndroidNotificationPriority.HIGH,
  }),
});

// An order push while the app is open refreshes the order lists at once
// instead of waiting for the next poll.
Notifications.addNotificationReceivedListener(() => {
  eventEmitter.emit(ORDERS_REFRESH_EVENT);
});

const pushNotificationManager = {
  soundRef: null,
  // Last successful registration, so a new sound choice can be re-sent.
  registration: null,
  // Registration running now, shared by both order screens mounting together.
  pending: null,
  permissionAlertShown: false,

  // Registers once per shop and branch; both order screens call this on mount.
  async initialize(options, branchid, soundRef, dictionary) {
    this.soundRef = soundRef;
    this.dictionary = dictionary || this.dictionary || null;
    const key = `${options?.url_pushToken}|${branchid}`;

    if (this.registration?.key === key) {
      return;
    }
    if (this.pending?.key === key) {
      await this.pending.promise;
      return;
    }

    const promise = (async () => {
      const token = await this.registerForPushNotificationsAsync();
      if (token) {
        await this.savePushTokenToBackend(token, options, branchid);
        this.registration = { key, token, options, branchid };
        if (__DEV__) console.log('Push notifications initialized.');
      }
    })();
    this.pending = { key, promise };
    try {
      await promise;
    } finally {
      if (this.pending?.promise === promise) this.pending = null;
    }
  },

  async updateSound() {
    if (!this.registration) {
      return;
    }
    const { token, options, branchid } = this.registration;
    await this.savePushTokenToBackend(token, options, branchid);
  },

  // A channel's sound is fixed once created, so each sound has its own
  // channel. Creating an existing channel again is a no-op.
  async createSoundChannelsAsync() {
    await Promise.all(NOTIFICATION_SOUNDS.map((sound) =>
      Notifications.setNotificationChannelAsync(sound.channelId, {
        name: sound.channelId === 'kovzyOrders' ? 'kovzyOrders' : `kovzyOrders — ${sound.title}`,
        importance: Notifications.AndroidImportance.MAX,
        sound: sound.file,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#ffffff',
      })
    ));
  },

  async registerForPushNotificationsAsync() {
    if (Platform.OS === 'android') {
      await this.createSoundChannelsAsync();
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      // Once per app session, not on every screen mount.
      if (!this.permissionAlertShown) {
        this.permissionAlertShown = true;
        const d = this.dictionary || {};
        appAlert(
          d['errors.TITLE'] || 'Error',
          d['errors.PUSH_PERMISSION'] || "Notifications are turned off, so you won't be alerted about new orders while the app is closed. Turn them on in the phone settings.", undefined, { kind: "error" }
        );
      }
      return null;
    }

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;

    if (!projectId) {
      throw new Error('Project ID not found');
    }

    const pushToken = (
      await Notifications.getExpoPushTokenAsync({
        projectId,
      })
    ).data;

    if (__DEV__) console.log('Expo Push Token:', pushToken);
    return pushToken;
  },

  async savePushTokenToBackend(token, options, branchid) {
    const deviceId = await Application.getAndroidId();
    const sound = await getSelectedNotificationSound();
    const response = await axiosInstance.post(options?.url_pushToken, {
      token,
      branch_id: branchid,
      device_id: deviceId,
      notification_sound: sound.file,
      notification_channel: sound.channelId,
    });

    if (response.data?.status) {
      console.log('Push token saved to backend successfully!');
      return;
    }

    throw new Error('Push token was not accepted by the backend.');
  },
};

export default pushNotificationManager;
