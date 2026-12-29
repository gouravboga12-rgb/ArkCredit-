const Consumer = require('../models/Consumer');

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

function isValidExpoPushToken(token) {
  return (
    typeof token === 'string' &&
    (token.startsWith('ExponentPushToken[') || token.startsWith('ExpoPushToken['))
  );
}

function resolveTapScreen(type) {
  if (type === 'emi_reminder' || type === 'overdue_alert' || type === 'emi_assigned') {
    return 'PayDues';
  }
  return 'Notifications';
}

async function postToExpoPushApi(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return { sent: 0 };

  let sent = 0;
  const staleTokens = [];

  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    try {
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-Encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(chunk),
      });
      const json = await res.json().catch(() => null);
      if (json && Array.isArray(json.data)) {
        json.data.forEach((ticket, idx) => {
          if (ticket.status === 'ok') {
            sent += 1;
          } else if (ticket.details && ticket.details.error === 'DeviceNotRegistered') {
            staleTokens.push(chunk[idx].to);
          }
        });
      }
    } catch (err) {
      console.warn('[PushService] Expo Push API request warning:', err.message);
    }
  }

  if (staleTokens.length > 0) {
    await Consumer.updateMany(
      { expoPushTokens: { $in: staleTokens } },
      { $pull: { expoPushTokens: { $in: staleTokens } } }
    ).catch(() => {});
  }

  return { sent, pruned: staleTokens.length };
}

/**
 * Sends an external lock-screen Expo Push Notification to one consumer or all opted-in consumers (broadcast).
 */
async function sendPushForNotification(consumerId, notif) {
  try {
    if (!notif || !notif.title || !notif.message) return;
    const isReminderType = notif.type === 'emi_reminder' || notif.type === 'overdue_alert';

    const query = consumerId
      ? { id: consumerId, expoPushTokens: { $exists: true, $ne: [] } }
      : { expoPushTokens: { $exists: true, $ne: [] } };

    const consumers = await Consumer.find(query).lean();
    if (!consumers || consumers.length === 0) return;

    const messages = [];
    for (const c of consumers) {
      const prefs = c.notificationPreferences || {};
      if (prefs.pushEnabled === false) continue;
      if (isReminderType && prefs.emiReminders === false) continue;

      const tokens = Array.isArray(c.expoPushTokens) ? c.expoPushTokens.filter(isValidExpoPushToken) : [];
      for (const token of tokens) {
        messages.push({
          to: token,
          sound: 'default',
          priority: 'high',
          channelId: 'emi-reminders',
          title: notif.title,
          body: notif.message,
          data: {
            notificationId: notif.id,
            type: notif.type || 'general',
            screen: resolveTapScreen(notif.type),
          },
        });
      }
    }

    if (messages.length > 0) {
      await postToExpoPushApi(messages);
    }
  } catch (err) {
    console.warn('[PushService] Failed to dispatch push:', err.message);
  }
}

module.exports = {
  isValidExpoPushToken,
  sendPushForNotification,
};
