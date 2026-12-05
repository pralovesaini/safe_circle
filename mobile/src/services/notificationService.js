import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import secureStorage from './secureStorage';

export const NOTIF_PREF_KEY = 'safecircle_notifications_enabled';

let channelsReady = false;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true
  })
});

export const notificationService = {
  async ensureChannels() {
    if (channelsReady || Platform.OS !== 'android') return;
    try {
      await Notifications.setNotificationChannelAsync('sos-alerts', {
        name: 'SOS Emergency Alerts',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 350, 200, 350],
        lightColor: '#FF4D6D',
        sound: 'default'
      });

      await Notifications.setNotificationChannelAsync('safety-updates', {
        name: 'Safety Reports, Bulletins & Chat',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 200],
        lightColor: '#F46484',
        sound: 'default'
      });
      channelsReady = true;
    } catch (e) {
      // Safe fallback
    }
  },

  async isPreferenceEnabled() {
    try {
      const saved = await secureStorage.getItem(NOTIF_PREF_KEY);
      return saved === null ? true : Boolean(saved);
    } catch (e) {
      return true;
    }
  },

  async requestPermissionIfNeeded() {
    if (Platform.OS === 'web') return false;
    try {
      await this.ensureChannels();
      const { status: existing } = await Notifications.getPermissionsAsync();
      if (existing === 'granted') return true;
      const { status } = await Notifications.requestPermissionsAsync();
      return status === 'granted';
    } catch (e) {
      return false;
    }
  },

  async showLocalNotification({ title, body, type = 'SYSTEM', data = {} }) {
    if (Platform.OS === 'web') return null;
    try {
      const prefEnabled = await this.isPreferenceEnabled();
      if (!prefEnabled) return null;

      await this.ensureChannels();
      const { status } = await Notifications.getPermissionsAsync();
      if (status !== 'granted') return null;

      const channelId = type === 'SOS' ? 'sos-alerts' : 'safety-updates';
      return await Notifications.scheduleNotificationAsync({
        content: {
          title: title || 'SafeCircle Alert',
          body: body || '',
          data: { type, ...data },
          sound: 'default',
          priority:
            type === 'SOS'
              ? Notifications.AndroidNotificationPriority.MAX
              : Notifications.AndroidNotificationPriority.HIGH,
          ...(Platform.OS === 'android' ? { channelId } : {})
        },
        trigger: null
      });
    } catch (e) {
      return null;
    }
  }
};

export default notificationService;
