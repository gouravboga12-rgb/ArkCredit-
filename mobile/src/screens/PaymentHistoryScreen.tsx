import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { ArrowRight, Calendar, CheckCircle2, IndianRupee, Receipt } from 'lucide-react-native';
import { mobileApi } from '../core/api';
import { realtimeBus } from '../core/events';
import {
  DuesPlan,
  Payment,
  calculatePlanOverdue,
  formatCurrency,
  formatDisplayDate,
} from '../core/shared';
import { StatusBadge } from '../components/StatusBadge';
import { COLORS, RADII } from '../theme/colors';

export const PaymentHistoryScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const [tab, setTab] = useState<'payments' | 'ledger'>('payments');
  const [payments, setPayments] = useState<Payment[]>([]);
  const [plans, setPlans] = useState<DuesPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    try {
      const [payList, dues] = await Promise.all([
        mobileApi.getPaymentHistory().catch(() => []),
        mobileApi.getDues().catch(() => null),
      ]);
      setPayments(Array.isArray(payList) ? payList : []);
      setPlans(dues?.allPlans || dues?.plans || []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  useEffect(() => {
    const u1 = realtimeBus.on('PAYMENT_RECEIVED', () => loadData(true));
    const u2 = realtimeBus.on('DUES_UPDATED', () => loadData(true));
    return () => {
      u1();
      u2();
    };
  }, [loadData]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topHeader}>
        <Text style={styles.pageTitle}>Payments &amp; EMI Ledger</Text>
        <View style={styles.tabRow}>
          <TouchableOpacity
            onPress={() => setTab('payments')}
            style={[styles.tabPill, tab === 'payments' && styles.tabPillActive]}
          >
            <Text style={[styles.tabText, tab === 'payments' && styles.tabTextActive]}>
              Payments ({payments.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setTab('ledger')}
            style={[styles.tabPill, tab === 'ledger' && styles.tabPillActive]}
          >
            <Text style={[styles.tabText, tab === 'ledger' && styles.tabTextActive]}>
              EMI Schedule ({plans.length})
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {tab === 'payments' ? (
        <FlatList
          data={payments}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => loadData(true)} tintColor={COLORS.gold} />
          }
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            !loading ? (
              <View style={styles.emptyWrap}>
                <Receipt size={38} color={COLORS.textDim} />
                <Text style={styles.emptyTitle}>No Payments Yet</Text>
                <Text style={styles.emptySub}>Your EMI payment receipts will appear here.</Text>
              </View>
            ) : undefined
          }
          renderItem={({ item }) => {
            const isAdminOffline = String(item.source || '').startsWith('offline');
            return (
              <TouchableOpacity
                onPress={() => navigation.navigate('Receipt', { paymentId: item.id, payment: item })}
                activeOpacity={0.85}
                style={styles.payCard}
              >
                <View style={styles.payIcon}>
                  <IndianRupee size={16} color={COLORS.successLight} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.payTitle}>{item.planTitle || 'Weekly EMI Repayment'}</Text>
                  <Text style={styles.payDesc}>
                    {item.installmentDescription || 'Weekly EMI Paid'}
                    {item.planReference ? ` • ${item.planReference}` : ''}
                  </Text>
                  <View style={styles.payMetaRow}>
                    <Text style={styles.payDate}>{formatDisplayDate(item.createdAt, true)}</Text>
                    <Text style={styles.sourceTag}>
                      {isAdminOffline
                        ? `Updated by Admin${item.recordedBy ? `: ${item.recordedBy}` : ''}`
                        : `Paid Online • ${item.mode}`}
                    </Text>
                  </View>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.payAmt}>{formatCurrency(item.amount)}</Text>
                  <Text style={styles.viewReceipt}>Receipt →</Text>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      ) : (
        <FlatList
          data={plans}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => loadData(true)} tintColor={COLORS.gold} />
          }
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const totalEmis = Math.max(1, item.totalEmis || 4);
            const paidEmis = Math.max(0, totalEmis - (item.remainingEmis || 0));
            const pct = Math.min(100, Math.round((paidEmis / totalEmis) * 100));
            const overdueInfo = calculatePlanOverdue(item);
            const partialPaid = Math.max(0, Number(item.partialEmiPaid) || 0);
            const isClosed = String(item.status) === 'closed' || String(item.status) === 'completed' || item.outstandingAmount <= 0;

            return (
              <View style={styles.ledgerCard}>
                <View style={styles.ledgerTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.payTitle}>{item.title}</Text>
                    <Text style={styles.payDesc}>Ref: {item.referenceNumber}</Text>
                  </View>
                  <StatusBadge
                    label={isClosed ? 'Completed' : overdueInfo.isOverdue ? `${overdueInfo.missedWeeks} wk delayed` : 'Active'}
                    tone={isClosed ? 'success' : overdueInfo.isOverdue ? 'danger' : 'warning'}
                  />
                </View>

                <View style={styles.progressBarBg}>
                  <View style={[styles.progressBarFill, { width: `${pct}%` }]} />
                </View>
                <View style={styles.ledgerStats}>
                  <Text style={styles.ledgerMeta}>{paidEmis}/{totalEmis} EMIs Paid ({pct}%)</Text>
                  <Text style={styles.ledgerBal}>Balance: {formatCurrency(item.outstandingAmount)}</Text>
                </View>
                {partialPaid > 0 && (
                  <Text style={styles.partialNote}>
                    Partial paid toward current week: {formatCurrency(partialPaid)}
                  </Text>
                )}

                {!isClosed && (
                  <TouchableOpacity
                    onPress={() => navigation.navigate('PayDues', { planId: item.id })}
                    style={styles.payPlanBtn}
                  >
                    <Calendar size={14} color="#000" />
                    <Text style={styles.payPlanText}>
                      {overdueInfo.isOverdue
                        ? `Pay Delayed EMI (${formatCurrency(overdueInfo.mandatoryOverduePayable)})`
                        : `Pay Weekly EMI (${formatCurrency(item.emiAmount)})`}
                    </Text>
                    <ArrowRight size={14} color="#000" />
                  </TouchableOpacity>
                )}
                {isClosed && (
                  <View style={styles.doneRow}>
                    <CheckCircle2 size={14} color={COLORS.successLight} />
                    <Text style={styles.doneText}>Fully Paid</Text>
                  </View>
                )}
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  topHeader: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 12, borderBottomWidth: 1, borderColor: COLORS.border },
  pageTitle: { color: '#FFF', fontSize: 21, fontWeight: '800', marginBottom: 10 },
  tabRow: { flexDirection: 'row', gap: 8 },
  tabPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  tabPillActive: { backgroundColor: COLORS.gold, borderColor: COLORS.gold },
  tabText: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700' },
  tabTextActive: { color: '#000', fontWeight: '800' },
  listContent: { padding: 16, paddingBottom: 32 },
  emptyWrap: { alignItems: 'center', paddingTop: 72 },
  emptyTitle: { color: '#FFF', fontSize: 16, fontWeight: '700', marginTop: 12 },
  emptySub: { color: COLORS.textMuted, fontSize: 12, marginTop: 4 },
  payCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 10,
  },
  payIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(16,185,129,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(52,211,153,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  payTitle: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  payDesc: { color: COLORS.goldLight, fontSize: 11, marginTop: 2 },
  payMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  payDate: { color: COLORS.textMuted, fontSize: 10 },
  sourceTag: { color: COLORS.amberLight, fontSize: 10, fontWeight: '600' },
  payAmt: { color: COLORS.successLight, fontSize: 15, fontWeight: '900' },
  viewReceipt: { color: COLORS.gold, fontSize: 10, fontWeight: '700', marginTop: 3 },
  ledgerCard: {
    padding: 15,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    marginBottom: 12,
  },
  ledgerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  progressBarBg: { height: 7, borderRadius: 4, backgroundColor: '#27272A', overflow: 'hidden' },
  progressBarFill: { height: '100%', backgroundColor: COLORS.gold },
  ledgerStats: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  ledgerMeta: { color: COLORS.successLight, fontSize: 11, fontWeight: '700' },
  ledgerBal: { color: COLORS.gold, fontSize: 12, fontWeight: '800' },
  partialNote: { color: COLORS.amberLight, fontSize: 11, marginTop: 4, fontWeight: '600' },
  payPlanBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.gold,
    borderRadius: 10,
    paddingVertical: 10,
  },
  payPlanText: { color: '#000', fontSize: 12, fontWeight: '800' },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  doneText: { color: COLORS.successLight, fontSize: 12, fontWeight: '700' },
});
