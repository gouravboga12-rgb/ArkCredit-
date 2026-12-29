import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { Consumer, ConsumerSession } from './shared';

interface MobileAuthState {
  consumerSession: ConsumerSession | null;
  hasHydrated: boolean;
  unreadNotificationsCount: number;
  expoPushToken: string | null;
  setHasHydrated: (val: boolean) => void;
  setConsumerSession: (session: ConsumerSession | null) => void;
  updateConsumer: (updates: Partial<Consumer>) => void;
  setUnreadNotificationsCount: (count: number) => void;
  setExpoPushToken: (token: string | null) => void;
  clearSession: () => void;
}

export const useMobileStore = create<MobileAuthState>()(
  persist(
    (set, get) => ({
      consumerSession: null,
      hasHydrated: false,
      unreadNotificationsCount: 0,
      expoPushToken: null,

      setHasHydrated: (val) => set({ hasHydrated: val }),

      setConsumerSession: (session) => set({ consumerSession: session }),

      updateConsumer: (updates) => {
        const current = get().consumerSession;
        if (!current) return;
        set({
          consumerSession: {
            ...current,
            consumer: {
              ...current.consumer,
              ...updates,
            },
          },
        });
      },

      setUnreadNotificationsCount: (count) => set({ unreadNotificationsCount: Math.max(0, count) }),

      setExpoPushToken: (token) => set({ expoPushToken: token }),

      clearSession: () =>
        set({
          consumerSession: null,
          unreadNotificationsCount: 0,
        }),
    }),
    {
      name: 'akr_mobile_session_store',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        consumerSession: state.consumerSession,
        expoPushToken: state.expoPushToken,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
