import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { mobileApi } from '../core/api';
import { useMobileStore } from '../core/store';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function configureNotificationChannel() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('emi-reminders', {
      name: 'EMI Due & Payment Alerts',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#D4AF37',
    });
  }
}

/**
 * Registers device for Expo Push Notifications (works in EAS Dev Client / APK builds with FCM v1;
 * gracefully skips token failure inside stock Expo Go on Android SDK 53+).
 */
export async function registerForExpoPushNotificationsAsync(): Promise<string | null> {
  try {
    await configureNotificationChannel();
    if (!Device.isDevice) return null;

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') return null;

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

    // In stock Expo Go Android SDK 53+, getExpoPushTokenAsync without dev build will throw; catch gracefully
    const tokenRes = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();

    const token = tokenRes?.data;
    if (token) {
      useMobileStore.getState().setExpoPushToken(token);
      if (useMobileStore.getState().consumerSession?.token) {
        await mobileApi.registerPushToken(token, Platform.OS).catch(() => {});
      }
      return token;
    }
  } catch (err) {
    // Expected inside stock Expo Go Android without EAS Dev Build; local reminders & Socket still work
    console.log('[Push] Remote token skipped (Expo Go or missing EAS projectId):', String(err));
  }
  return null;
}

export async function scheduleLocalReminderPreview(title: string, body: string, seconds = 1) {
  try {
    await configureNotificationChannel();
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: 'default',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: Math.max(1, seconds),
        channelId: 'emi-reminders',
      },
    });
  } catch {}
}
