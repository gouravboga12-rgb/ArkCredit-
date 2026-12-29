import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CreditCard,
  ShieldCheck,
  Sparkles,
} from 'lucide-react-native';
import { mobileApi } from '../core/api';
import { realtimeBus } from '../core/events';
import { useMobileStore } from '../core/store';
import {
  DueStatus,
  DuesPlan,
  calculateLtvSummary,
  calculatePlanOverdue,
  formatCurrency,
  formatDisplayDate,
  normalizeLtvPercent,
} from '../core/shared';
import { AkrLogo } from '../components/AkrLogo';
import { DuePaymentCard } from '../components/DuePaymentCard';
import { GoldButton } from '../components/Buttons';
import { checkForBackendOtaUpdate, reloadOtaUpdateNow } from '../services/otaUpdates';
import { COLORS, RADII } from '../theme/colors';

export const HomeScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const consumerSession = useMobileStore((s) => s.consumerSession);
  const unreadCount = useMobileStore((s) => s.unreadNotificationsCount);
  const setUnreadCount = useMobileStore((s) => s.setUnreadNotificationsCount);
  const updateConsumer = useMobileStore((s) => s.updateConsumer);

  const consumer = consumerSession?.consumer;

  const [duesData, setDuesData] = useState<{
    creditLimit?: number;
    ltvLimitPercent?: number;
    itvLimitPercent?: number;
    usableCreditLimit?: number;
    availableCredit?: number;
    totalOutstanding: number;
    nextEmiAmount: number;
    nextEmiDate: string;
    isDueSoon: boolean;
    dueStatus: DueStatus;
    plans: DuesPlan[];
    allPlans: DuesPlan[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [otaUpdateReady, setOtaUpdateReady] = useState(false);

  const fetchAll = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    try {
      const [dues, profile, notifs] = await Promise.all([
        mobileApi.getDues().catch(() => null),
        mobileApi.getProfile().catch(() => null),
        mobileApi.getNotifications().catch(() => null),
      ]);
      if (dues) setDuesData(dues);
      if (profile) updateConsumer(profile);
      if (Array.isArray(notifs)) {
        setUnreadCount(notifs.filter((n) => !n.read).length);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [updateConsumer, setUnreadCount]);

  useEffect(() => {
    fetchAll(false);
    checkForBackendOtaUpdate(false).then((res) => {
      if (res.isAvailable && !res.applied) setOtaUpdateReady(true);
    });
  }, [fetchAll]);

  useEffect(() => {
    const unsubs = [
      realtimeBus.on('CONSUMER_UPDATED', () => fetchAll(true)),
      realtimeBus.on('DUES_UPDATED', () => fetchAll(true)),
      realtimeBus.on('PAYMENT_RECEIVED', () => fetchAll(true)),
      realtimeBus.on('NOTIFICATION_NEW', () => fetchAll(true)),
      realtimeBus.on('APP_UPDATE_READY', () => setOtaUpdateReady(true)),
    ];
    return () => unsubs.forEach((u) => u());
  }, [fetchAll]);

  const effectiveCreditLimit = useMemo(() => {
    if (duesData?.creditLimit && duesData.creditLimit > 0) return duesData.creditLimit;
    return consumer?.creditLimit || 0;
  }, [duesData, consumer]);

  const effectiveLtvPercent = useMemo(() => {
    const raw =
      duesData?.ltvLimitPercent ??
      duesData?.itvLimitPercent ??
      consumer?.ltvLimitPercent ??
      consumer?.itvLimitPercent ??
      100;
    return normalizeLtvPercent(raw, 100);
  }, [duesData, consumer]);

  const isAccountBlocked = consumer?.status === 'blocked' || consumer?.status === 'inactive';
  const isCardSuspended = consumer?.cardStatus === 'suspended' || isAccountBlocked;
  const isCardApproved = !isCardSuspended && (Boolean(consumer?.cardApproved) || consumer?.cardStatus === 'approved');
  const isCardPending = !isCardSuspended && !isCardApproved && consumer?.cardStatus === 'pending';

  const overdueSummary = useMemo(() => {
    const plans = duesData?.plans || [];
    const overdueInfos = plans.map((p) => calculatePlanOverdue(p)).filter((i) => i.isOverdue);
    const hasOverdue = overdueInfos.length > 0;
    const overdueEmiTotal = overdueInfos.reduce((sum, i) => sum + i.overdueEmiTotal, 0);
    const overdueLateFees = plans.reduce((sum, p) => sum + (Number(p.overdueAmount) || 0), 0);
    return { hasOverdue, overdueEmiTotal, overdueLateFees };
  }, [duesData]);

  const ltv = useMemo(
    () => calculateLtvSummary(effectiveCreditLimit, effectiveLtvPercent, duesData?.totalOutstanding || 0),
    [effectiveCreditLimit, effectiveLtvPercent, duesData]
  );

  const activePlansCount = duesData?.plans?.length || 0;
  const hasCompletedPastLoans = activePlansCount === 0 && (duesData?.allPlans?.length || 0) > 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchAll(true)} tintColor={COLORS.gold} />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Top Bar */}
        <View style={styles.topRow}>
          <AkrLogo size="sm" />
          <View style={styles.topActions}>
            <TouchableOpacity
              onPress={() => navigation.navigate('Notifications')}
              style={styles.bellBtn}
            >
              <Bell size={18} color="#FFF" />
              {unreadCount > 0 && (
                <View style={styles.badgeCount}>
                  <Text style={styles.badgeCountText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => navigation.navigate('MainTabs', { screen: 'Profile' })}
              style={styles.avatarBtn}
            >
              {consumer?.avatarUrl ? (
                <Image source={{ uri: consumer.avatarUrl }} style={styles.avatarImg} />
              ) : (
                <Text style={styles.avatarInitial}>
                  {(consumer?.name || 'U').charAt(0).toUpperCase()}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* OTA Ready Banner */}
        {otaUpdateReady && (
          <TouchableOpacity onPress={reloadOtaUpdateNow} style={styles.otaBanner}>
            <Sparkles size={15} color="#000" />
            <Text style={styles.otaText}>New app update ready — tap here to apply now</Text>
          </TouchableOpacity>
        )}

        {/* Greeting */}
        <View style={styles.greetingBlock}>
          <Text style={styles.greetingTitle}>Hello, {consumer?.name || 'Valued Member'} 👋</Text>
          <Text style={styles.greetingSub}>Your financial journey matters to us.</Text>
        </View>

        {/* Outstanding Amount Card */}
        <LinearGradient
          colors={
            overdueSummary.hasOverdue
              ? ['#261111', '#170E0E']
              : ['#1E1910', '#141315']
          }
          style={[
            styles.amountCard,
            {
              borderColor: overdueSummary.hasOverdue
                ? 'rgba(239, 68, 68, 0.5)'
                : COLORS.borderGold,
            },
          ]}
        >
          <View style={styles.amountHeader}>
            <Text style={styles.amountLabel}>OUTSTANDING AMOUNT</Text>
            <View
              style={[
                styles.statusPill,
                overdueSummary.hasOverdue
                  ? styles.statusDanger
                  : duesData?.isDueSoon
                  ? styles.statusWarn
                  : styles.statusClear,
              ]}
            >
              <Text
                style={[
                  styles.statusPillText,
                  {
                    color: overdueSummary.hasOverdue
                      ? COLORS.dangerLight
                      : duesData?.isDueSoon
                      ? COLORS.amberLight
                      : COLORS.successLight,
                  },
                ]}
              >
                {overdueSummary.hasOverdue
                  ? '⚠ OVERDUE'
                  : duesData?.isDueSoon
                  ? 'DUE SOON'
                  : activePlansCount === 0
                  ? 'CLEAR'
                  : 'ON TRACK'}
              </Text>
            </View>
          </View>

          <Text style={styles.amountBig}>{formatCurrency(duesData?.totalOutstanding || 0)}</Text>

          <TouchableOpacity
            onPress={() => navigation.navigate('PayDues')}
            style={styles.amountFooter}
            activeOpacity={0.8}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.amountSubLabel}>
                {overdueSummary.hasOverdue ? 'DELAYED EMI + FEE DUE' : 'NEXT EMI DUE'}
              </Text>
              <Text style={styles.amountSubVal}>
                {formatCurrency(
                  (overdueSummary.hasOverdue
                    ? overdueSummary.overdueEmiTotal
                    : duesData?.nextEmiAmount || 0) + overdueSummary.overdueLateFees
                )}
                {overdueSummary.overdueLateFees > 0
                  ? ` (+${formatCurrency(overdueSummary.overdueLateFees)} fee)`
                  : ''}
              </Text>
            </View>

            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.amountSubLabel}>DUE DATE</Text>
              <Text style={styles.amountDateVal}>
                {duesData?.nextEmiDate ? formatDisplayDate(duesData.nextEmiDate) : 'No Active Dues'}
              </Text>
            </View>
          </TouchableOpacity>

          {activePlansCount > 0 && (
            <GoldButton
              title={activePlansCount > 1 ? 'Pay All / Pay Selected EMI' : 'Pay Now'}
              onPress={() => navigation.navigate('PayDues')}
              icon={<ArrowRight size={15} color="#000" />}
              style={{ marginTop: 14 }}
            />
          )}
        </LinearGradient>

        {/* Card Status Widget */}
        {!loading && isCardSuspended && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => navigation.navigate('MainTabs', { screen: 'Cards' })}
            style={[
              styles.cardWidget,
              {
                backgroundColor: '#211313',
                borderColor: isAccountBlocked ? 'rgba(239,68,68,0.5)' : 'rgba(245,158,11,0.45)',
              },
            ]}
          >
            <View style={styles.widgetHeader}>
              <View style={styles.widgetTitleRow}>
                <CreditCard size={16} color={COLORS.amberLight} />
                <Text style={styles.widgetTitle}>AKR EMI Privilege Card</Text>
              </View>
              <View style={styles.suspendedPill}>
                <Text style={styles.suspendedPillText}>
                  {isAccountBlocked ? 'Card Blocked' : 'Card Suspended'}
                </Text>
              </View>
            </View>
            <Text style={styles.suspendedDesc}>
              Your Privilege Card is currently {isAccountBlocked ? 'blocked' : 'temporarily suspended'} by store administration. New EMI plans cannot be assigned, while existing dues remain payable. Tap to view details.
            </Text>
          </TouchableOpacity>
        )}

        {!loading && isCardApproved && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => navigation.navigate('MainTabs', { screen: 'Cards' })}
          >
            <LinearGradient colors={['#17140B', '#241A0B']} style={styles.approvedWidget}>
              <View style={styles.widgetHeader}>
                <View style={styles.widgetTitleRow}>
                  <CreditCard size={16} color={COLORS.gold} />
                  <Text style={styles.widgetTitle}>AKR EMI Card Borrowing Limit</Text>
                </View>
                <View style={styles.ltvPill}>
                  <Text style={styles.ltvPillText}>LTV Limit: {ltv.ltvPercent}%</Text>
                </View>
              </View>

              <View style={styles.limitGrid}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.capLabelGreen}>CAN BORROW</Text>
                  <Text style={styles.capValGreen}>{formatCurrency(ltv.availableCredit)}</Text>
                  <Text style={styles.capSubSky}>Cap: {formatCurrency(ltv.usableLimit)}</Text>
                </View>
                <View style={styles.limitDivider} />
                <View style={{ flex: 1, alignItems: 'center' }}>
                  <Text style={styles.capLabelMuted}>CARD LIMIT</Text>
                  <Text style={styles.capValGold}>{formatCurrency(effectiveCreditLimit)}</Text>
                </View>
                <View style={styles.limitDivider} />
                <View style={{ flex: 1, alignItems: 'flex-end' }}>
                  <Text style={styles.capLabelMuted}>ACTIVE DUES</Text>
                  <Text style={styles.capValWhite}>{formatCurrency(duesData?.totalOutstanding || 0)}</Text>
                </View>
              </View>

              <View style={styles.progressTrack}>
                <View style={[styles.progressUsed, { width: `${ltv.usagePercent}%` }]} />
              </View>
              <View style={styles.progressLabels}>
                <Text style={styles.progressText}>{ltv.usagePercent}% Usage (of LTV Cap)</Text>
                <Text style={[styles.progressText, { color: COLORS.successLight }]}>
                  {100 - ltv.usagePercent}% available to spend
                </Text>
              </View>
            </LinearGradient>
          </TouchableOpacity>
        )}

        {/* Weekly EMI Payments Section */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>WEEKLY EMI PAYMENTS</Text>
            <View style={styles.pendingPill}>
              <Text style={styles.pendingPillText}>{activePlansCount} Pending</Text>
            </View>
          </View>
          <Text style={styles.sectionRight}>Weekly Schedule</Text>
        </View>

        {activePlansCount > 0 ? (
          duesData!.plans.map((plan) => (
            <DuePaymentCard
              key={plan.id}
              plan={plan}
              onPayNow={(planId) => navigation.navigate('PayDues', { planId })}
            />
          ))
        ) : hasCompletedPastLoans ? (
          <View style={styles.emptyCard}>
            <ShieldCheck size={20} color={COLORS.successLight} />
            <View style={{ flex: 1 }}>
              <Text style={styles.emptyTitle}>All Payments are Clear!</Text>
              <Text style={styles.emptySub}>You have cleared all your assigned EMI plans.</Text>
            </View>
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <Sparkles size={20} color={COLORS.gold} />
            <View style={{ flex: 1 }}>
              <Text style={styles.emptyTitle}>No Active Loans or EMIs</Text>
              <Text style={styles.emptySub}>
                {isCardApproved
                  ? `Your ${formatCurrency(ltv.usableLimit)} usable LTV limit is ready for store purchases.`
                  : isCardPending
                  ? 'Your EMI card application is under verification.'
                  : 'Apply for the AKR EMI Privilege Card in the Cards tab.'}
              </Text>
            </View>
          </View>
        )}

        {!isCardApproved && !isCardPending && !isCardSuspended && (
          <TouchableOpacity
            onPress={() => navigation.navigate('MainTabs', { screen: 'Cards' })}
            activeOpacity={0.85}
          >
            <LinearGradient colors={['#1A1408', '#2A1E0A']} style={styles.applyBanner}>
              <Text style={styles.applyTag}>PRE-APPROVED PRIVILEGE</Text>
              <Text style={styles.applyHeading}>Apply for AKR EMI Privilege Card</Text>
              <Text style={styles.applyDesc}>
                Get up to ₹50,000 – ₹1,00,000 instant store credit with 0% interest weekly EMIs.
              </Text>
            </LinearGradient>
          </TouchableOpacity>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { paddingHorizontal: 18, paddingBottom: 32 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bellBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeCount: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: COLORS.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeCountText: { color: '#FFF', fontSize: 9, fontWeight: '800' },
  avatarBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(212,175,55,0.18)',
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarInitial: { color: COLORS.gold, fontWeight: '800', fontSize: 15 },
  otaBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.gold,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
  },
  otaText: { color: '#000', fontSize: 11, fontWeight: '800', flex: 1 },
  greetingBlock: { marginBottom: 14 },
  greetingTitle: { color: '#FFF', fontSize: 22, fontWeight: '800' },
  greetingSub: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  amountCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 18,
    marginBottom: 14,
  },
  amountHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  amountLabel: { color: COLORS.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  statusPill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  statusDanger: { backgroundColor: 'rgba(239,68,68,0.15)', borderColor: 'rgba(239,68,68,0.4)' },
  statusWarn: { backgroundColor: 'rgba(245,158,11,0.15)', borderColor: 'rgba(245,158,11,0.4)' },
  statusClear: { backgroundColor: 'rgba(16,185,129,0.15)', borderColor: 'rgba(16,185,129,0.4)' },
  statusPillText: { fontSize: 10, fontWeight: '800' },
  amountBig: { color: '#FFF', fontSize: 34, fontWeight: '900', marginTop: 8, marginBottom: 12 },
  amountFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  amountSubLabel: { color: COLORS.textMuted, fontSize: 9, fontWeight: '700', letterSpacing: 0.7 },
  amountSubVal: { color: COLORS.dangerLight, fontSize: 13, fontWeight: '800', marginTop: 2 },
  amountDateVal: { color: '#FFF', fontSize: 13, fontWeight: '800', marginTop: 2 },
  cardWidget: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 15,
    marginBottom: 16,
  },
  widgetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  widgetTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  widgetTitle: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  suspendedPill: {
    backgroundColor: 'rgba(245,158,11,0.18)',
    borderColor: 'rgba(245,158,11,0.45)',
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  suspendedPillText: { color: COLORS.amberLight, fontSize: 10, fontWeight: '800' },
  suspendedDesc: { color: COLORS.textSecondary, fontSize: 12, lineHeight: 17 },
  approvedWidget: {
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 15,
    marginBottom: 16,
  },
  ltvPill: {
    backgroundColor: 'rgba(56,189,248,0.15)',
    borderColor: 'rgba(56,189,248,0.35)',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  ltvPillText: { color: COLORS.sky, fontSize: 10, fontWeight: '800' },
  limitGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(39,39,42,0.8)',
  },
  limitDivider: { width: 1, height: 32, backgroundColor: COLORS.border, marginHorizontal: 8 },
  capLabelGreen: { color: COLORS.successLight, fontSize: 9, fontWeight: '800' },
  capValGreen: { color: COLORS.successLight, fontSize: 14, fontWeight: '900', marginTop: 2 },
  capSubSky: { color: COLORS.sky, fontSize: 9, marginTop: 2 },
  capLabelMuted: { color: COLORS.textMuted, fontSize: 9, fontWeight: '700' },
  capValGold: { color: COLORS.gold, fontSize: 13, fontWeight: '800', marginTop: 2 },
  capValWhite: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '800', marginTop: 2 },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#27272A',
    marginTop: 10,
    overflow: 'hidden',
  },
  progressUsed: { height: '100%', backgroundColor: COLORS.amberLight, borderRadius: 3 },
  progressLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 5 },
  progressText: { color: COLORS.textMuted, fontSize: 10, fontWeight: '600' },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    marginTop: 4,
  },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  pendingPill: {
    backgroundColor: 'rgba(212,175,55,0.14)',
    borderColor: 'rgba(212,175,55,0.35)',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  pendingPillText: { color: COLORS.gold, fontSize: 10, fontWeight: '700' },
  sectionRight: { color: COLORS.gold, fontSize: 11, fontWeight: '700' },
  emptyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 14,
  },
  emptyTitle: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  emptySub: { color: COLORS.textMuted, fontSize: 11, marginTop: 2, lineHeight: 16 },
  applyBanner: {
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 16,
  },
  applyTag: { color: COLORS.gold, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  applyHeading: { color: '#FFF', fontSize: 16, fontWeight: '800', marginTop: 4 },
  applyDesc: { color: COLORS.textSecondary, fontSize: 12, marginTop: 4, lineHeight: 17 },
});
