import React, { useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { initMobileSocket, syncConsumerSocketRooms } from './src/core/socket';
import { useMobileStore } from './src/core/store';
import { realtimeBus } from './src/core/events';
import { AppNavigator } from './src/navigation/AppNavigator';
import { registerForExpoPushNotificationsAsync } from './src/services/notifications';
import { checkForBackendOtaUpdate } from './src/services/otaUpdates';

export default function App() {
  const navigationRef = useRef<any>(null);
  const hasHydrated = useMobileStore((s) => s.hasHydrated);
  const consumerSession = useMobileStore((s) => s.consumerSession);

  useEffect(() => {
    initMobileSocket();
  }, []);

  // Re-sync Socket rooms + register push token once authenticated
  useEffect(() => {
    if (hasHydrated && consumerSession?.token) {
      syncConsumerSocketRooms();
      registerForExpoPushNotificationsAsync().catch(() => {});
    }
  }, [hasHydrated, consumerSession?.token]);

  // Foreground AppState sync (zero polling)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') {
        initMobileSocket();
        syncConsumerSocketRooms();
        realtimeBus.emit('DUES_UPDATED');
        checkForBackendOtaUpdate(false).catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  // Deep-link when customer taps a lock-screen Expo push notification
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      const screen = resp?.notification?.request?.content?.data?.screen as string | undefined;
      if (navigationRef.current && useMobileStore.getState().consumerSession?.token) {
        if (screen === 'PayDues') {
          navigationRef.current.navigate('PayDues');
        } else {
          navigationRef.current.navigate('Notifications');
        }
      }
    });
    return () => sub.remove();
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <AppNavigator navigationRef={navigationRef} />
    </SafeAreaProvider>
  );
}
