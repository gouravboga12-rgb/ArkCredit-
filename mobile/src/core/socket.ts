import { io, Socket } from 'socket.io-client';
import { WS_URL } from './config';
import { realtimeBus } from './events';
import { useMobileStore } from './store';

let socket: Socket | null = null;

function handleConsumerUpdated(payload: any) {
  if (!payload) return;
  const store = useMobileStore.getState();
  const consumer = store.consumerSession?.consumer;
  if (!consumer) return;

  if (payload.consumerId === consumer.id || payload.mobile === consumer.mobile) {
    const resolvedLtv = payload.ltvLimitPercent ?? payload.itvLimitPercent;
    store.updateConsumer({
      ...(payload.creditLimit !== undefined ? { creditLimit: Number(payload.creditLimit) } : {}),
      ...(resolvedLtv !== undefined
        ? { ltvLimitPercent: Number(resolvedLtv), itvLimitPercent: Number(resolvedLtv) }
        : {}),
      ...(payload.cardApproved !== undefined ? { cardApproved: payload.cardApproved } : {}),
      ...(payload.cardStatus ? { cardStatus: payload.cardStatus } : {}),
      ...(payload.status ? { status: payload.status } : {}),
    });
    realtimeBus.emit('CONSUMER_UPDATED', payload);
  }
}

export function initMobileSocket(): Socket {
  if (socket) return socket;

  socket = io(WS_URL, {
    path: '/api/socket.io',
    transports: ['websocket'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 10000,
  });

  socket.on('connect', () => {
    syncConsumerSocketRooms();
  });

  socket.on('reconnect', () => {
    syncConsumerSocketRooms();
  });

  socket.on('CONSUMER_UPDATED', handleConsumerUpdated);
  socket.on('DUES_UPDATED', (data) => realtimeBus.emit('DUES_UPDATED', data));
  socket.on('PAYMENT_RECEIVED', (data) => realtimeBus.emit('PAYMENT_RECEIVED', data));
  socket.on('NOTIFICATION_NEW', (data) => {
    const store = useMobileStore.getState();
    store.setUnreadNotificationsCount(store.unreadNotificationsCount + 1);
    realtimeBus.emit('NOTIFICATION_NEW', data);
  });

  return socket;
}

export function syncConsumerSocketRooms() {
  if (!socket || !socket.connected) return;
  const consumer = useMobileStore.getState().consumerSession?.consumer;
  if (consumer?.id) {
    socket.emit('join:consumer', consumer.id);
  }
  if (consumer?.mobile) {
    socket.emit('join:mobile', consumer.mobile);
  }
}

export function disconnectMobileSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
