import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { ArrowLeft, Bell, Calendar, CheckCheck, CreditCard, Sparkles, Trash2 } from 'lucide-react-native';
import { mobileApi } from '../core/api';
import { realtimeBus } from '../core/events';
import { useMobileStore } from '../core/store';
import { AppNotification, formatDisplayDate } from '../core/shared';
import { COLORS, RADII } from '../theme/colors';

export const NotificationsScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const setUnreadCount = useMobileStore((s) => s.setUnreadNotificationsCount);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadNotifs = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    try {
      const list = await mobileApi.getNotifications();
      const safeList = Array.isArray(list) ? list : [];
      setItems(safeList);
      setUnreadCount(safeList.filter((n) => !n.read).length);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [setUnreadCount]);

  useEffect(() => {
    loadNotifs(false);
  }, [loadNotifs]);

  useEffect(() => {
    return realtimeBus.on('NOTIFICATION_NEW', () => loadNotifs(true));
  }, [loadNotifs]);

  const handleReadAll = async () => {
    try {
      await mobileApi.markAllNotificationsRead();
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch {}
  };

  const handleClearAll = () => {
    if (items.length === 0) return;
    Alert.alert('Clear Notifications', 'Are you sure you want to clear all notifications?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear All',
        style: 'destructive',
        onPress: async () => {
          try {
            await mobileApi.clearAllNotifications();
            setItems([]);
            setUnreadCount(0);
          } catch {}
        },
      },
    ]);
  };

  const handleDeleteOne = async (id: string) => {
    setItems((prev) => {
      const next = prev.filter((n) => n.id !== id);
      setUnreadCount(next.filter((n) => !n.read).length);
      return next;
    });
    await mobileApi.deleteNotification(id).catch(() => loadNotifs(true));
  };

  const handlePressItem = async (notif: AppNotification) => {
    if (!notif.read) {
      setItems((prev) => {
        const next = prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n));
        setUnreadCount(next.filter((n) => !n.read).length);
        return next;
      });
      await mobileApi.markNotificationRead(notif.id).catch(() => {});
    }
  };

  const renderIcon = (type: string) => {
    if (type === 'emi_reminder' || type === 'overdue_alert') return <Calendar size={16} color={COLORS.amberLight} />;
    if (type === 'payment_confirmation') return <CreditCard size={16} color={COLORS.successLight} />;
    if (type.includes('card')) return <Sparkles size={16} color={COLORS.gold} />;
    return <Bell size={16} color={COLORS.sky} />;
  };

  const unreadCount = items.filter((n) => !n.read).length;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <ArrowLeft size={18} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        <View style={styles.headerActions}>
          {items.length > 0 && (
            <>
              <TouchableOpacity
                onPress={handleReadAll}
                disabled={unreadCount === 0}
                style={{ opacity: unreadCount > 0 ? 1 : 0.4 }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  <CheckCheck size={14} color={COLORS.gold} />
                  <Text style={styles.readAllText}>Read All</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleClearAll}>
                <Text style={styles.clearAllText}>Clear All</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadNotifs(true)} tintColor={COLORS.gold} />
        }
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          !loading ? (
            <View style={styles.emptyWrap}>
              <Bell size={40} color={COLORS.textDim} />
              <Text style={styles.emptyTitle}>No Notifications Yet</Text>
              <Text style={styles.emptySub}>
                EMI due alerts, payment confirmations, and card updates will appear here.
              </Text>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() => handlePressItem(item)}
            activeOpacity={0.85}
            style={[styles.card, !item.read && styles.unreadCard]}
          >
            <View style={styles.iconWrap}>{renderIcon(item.type)}</View>
            <View style={{ flex: 1 }}>
              <View style={styles.titleRow}>
                <Text style={styles.title}>{item.title}</Text>
                {!item.read && <View style={styles.dot} />}
              </View>
              <Text style={styles.message}>{item.message}</Text>
              <Text style={styles.time}>{formatDisplayDate(item.createdAt, true)}</Text>
            </View>
            <TouchableOpacity onPress={() => handleDeleteOne(item.id)} style={styles.deleteBtn}>
              <Trash2 size={15} color={COLORS.textMuted} />
            </TouchableOpacity>
          </TouchableOpacity>
        )}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: '#FFF', fontSize: 16, fontWeight: '800' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  readAllText: { color: COLORS.gold, fontSize: 12, fontWeight: '700' },
  clearAllText: { color: COLORS.dangerLight, fontSize: 12, fontWeight: '700' },
  listContent: { padding: 16, paddingBottom: 32 },
  emptyWrap: { alignItems: 'center', paddingTop: 80, paddingHorizontal: 28 },
  emptyTitle: { color: '#FFF', fontSize: 16, fontWeight: '700', marginTop: 14 },
  emptySub: { color: COLORS.textMuted, fontSize: 12, textAlign: 'center', marginTop: 6, lineHeight: 18 },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 10,
  },
  unreadCard: {
    borderColor: COLORS.borderGold,
    backgroundColor: '#1B1912',
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#121215',
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { color: '#FFF', fontSize: 13, fontWeight: '700', flex: 1 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: COLORS.gold },
  message: { color: COLORS.textSecondary, fontSize: 12, marginTop: 4, lineHeight: 17 },
  time: { color: COLORS.textDim, fontSize: 10, marginTop: 6 },
  deleteBtn: { padding: 4 },
});
