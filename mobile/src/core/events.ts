type Listener<T = any> = (payload: T) => void;

export type RealtimeEventType =
  | 'CONSUMER_UPDATED'
  | 'DUES_UPDATED'
  | 'PAYMENT_RECEIVED'
  | 'NOTIFICATION_NEW'
  | 'APP_UPDATE_READY';

class RealtimeEventBus {
  private listeners: Map<RealtimeEventType, Set<Listener>> = new Map();

  on<T = any>(event: RealtimeEventType, listener: Listener<T>): () => void {
    const set = this.listeners.get(event) || new Set();
    set.add(listener);
    this.listeners.set(event, set);
    return () => {
      set.delete(listener);
    };
  }

  emit<T = any>(event: RealtimeEventType, payload?: T): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.forEach((fn) => {
      try {
        fn(payload);
      } catch (err) {
        console.warn(`[RealtimeBus] Listener error for ${event}:`, err);
      }
    });
  }
}

export const realtimeBus = new RealtimeEventBus();
