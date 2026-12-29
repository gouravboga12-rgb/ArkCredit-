import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ban, Check, Clock, CreditCard, ShieldCheck, Sparkles } from 'lucide-react-native';
import { mobileApi } from '../core/api';
import { realtimeBus } from '../core/events';
import { useMobileStore } from '../core/store';
import {
  CardRequest,
  CardType,
  DuesPlan,
  calculateLtvSummary,
  formatCurrency,
  formatDisplayDate,
  normalizeLtvPercent,
} from '../core/shared';
import { GoldButton } from '../components/Buttons';
import { CardApplicationModal } from '../components/CardApplicationModal';
import { StatusBadge } from '../components/StatusBadge';
import { COLORS, RADII } from '../theme/colors';

export const CardsScreen: React.FC = () => {
  const consumer = useMobileStore((s) => s.consumerSession?.consumer);
  const updateConsumer = useMobileStore((s) => s.updateConsumer);

  const [cards, setCards] = useState<CardType[]>([]);
  const [myRequests, setMyRequests] = useState<CardRequest[]>([]);
  const [duesData, setDuesData] = useState<{
    creditLimit?: number;
    ltvLimitPercent?: number;
    totalOutstanding: number;
    plans: DuesPlan[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [applyModalOpen, setApplyModalOpen] = useState(false);

  const loadData = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    try {
      const [cardsRes, reqsRes, duesRes, profileRes] = await Promise.all([
        mobileApi.getCards().catch(() => []),
        mobileApi.getMyCardRequests().catch(() => []),
        mobileApi.getDues().catch(() => null),
        mobileApi.getProfile().catch(() => null),
      ]);
      if (Array.isArray(cardsRes)) setCards(cardsRes);
      if (Array.isArray(reqsRes)) setMyRequests(reqsRes);
      if (duesRes) setDuesData(duesRes);
      if (profileRes) updateConsumer(profileRes);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [updateConsumer]);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  useEffect(() => {
    const unsubs = [
      realtimeBus.on('CONSUMER_UPDATED', () => loadData(true)),
      realtimeBus.on('DUES_UPDATED', () => loadData(true)),
      realtimeBus.on('PAYMENT_RECEIVED', () => loadData(true)),
    ];
    return () => unsubs.forEach((u) => u());
  }, [loadData]);

  const activeRequest = myRequests[0] || null;
  const isSuspended =
    consumer?.cardStatus === 'suspended' ||
    consumer?.status === 'blocked' ||
    consumer?.status === 'inactive' ||
    activeRequest?.status === 'suspended';
  const isApproved =
    !isSuspended &&
    (Boolean(consumer?.cardApproved) ||
      consumer?.cardStatus === 'approved' ||
      activeRequest?.status === 'approved');
  const isPending = !isSuspended && !isApproved && (consumer?.cardStatus === 'pending' || activeRequest?.status === 'pending');

  const cardLimit = duesData?.creditLimit || consumer?.creditLimit || activeRequest?.creditLimitApproved || 0;
  const ltvPercent = normalizeLtvPercent(
    duesData?.ltvLimitPercent ?? consumer?.ltvLimitPercent ?? activeRequest?.ltvLimitPercent ?? 100,
    100
  );
  const ltv = useMemo(
    () => calculateLtvSummary(cardLimit, ltvPercent, duesData?.totalOutstanding || 0),
    [cardLimit, ltvPercent, duesData]
  );

  const primaryCardType: CardType = cards[0] || {
    id: 'card_emi_privilege',
    name: 'AKR EMI Privilege Card',
    imageUrl: '',
    features: ['0% Interest Weekly EMIs', 'Instant Store Approval', 'Zero Hidden Charges'],
    benefits: ['Bridal Silk & Jewellery Financing', 'Flexible 4–24 Week Tenures'],
    charges: { joiningFee: 0, annualFee: 0, interestRate: '0% Weekly EMI' },
    enabled: true,
  };

  const maskedCardNumber =
    consumer?.cardNumber ||
    (consumer?.mobile ? `5123 •••• •••• ${consumer.mobile.slice(-4)}` : '5123 •••• •••• 8842');

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadData(true)} tintColor={COLORS.gold} />
        }
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.pageTitle}>Privilege Card &amp; Limit</Text>
        <Text style={styles.pageSub}>Manage your AKR EMI Privilege Card and LTV Purchase Cap.</Text>

        {/* Visual Privilege Card */}
        <LinearGradient
          colors={
            isSuspended
              ? ['#2D1616', '#180E0E']
              : isApproved
              ? ['#272010', '#121215', '#1C170C']
              : ['#18181D', '#101013']
          }
          style={[
            styles.cardFace,
            {
              borderColor: isSuspended
                ? 'rgba(245,158,11,0.55)'
                : isApproved
                ? COLORS.borderGold
                : COLORS.border,
            },
          ]}
        >
          <View style={styles.cardTopRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <CreditCard size={18} color={isSuspended ? COLORS.amberLight : COLORS.gold} />
              <Text style={styles.cardBrand}>AKR PRIVILEGE CARD</Text>
            </View>
            <StatusBadge
              label={
                isSuspended
                  ? 'CARD SUSPENDED'
                  : isApproved
                  ? 'ACTIVE'
                  : isPending
                  ? 'IN REVIEW'
                  : 'NOT APPLIED'
              }
              tone={
                isSuspended ? 'warning' : isApproved ? 'success' : isPending ? 'info' : 'neutral'
              }
            />
          </View>

          <Text style={styles.cardNum}>{maskedCardNumber}</Text>

          <View style={styles.cardBottomRow}>
            <View>
              <Text style={styles.cardFieldLabel}>CARD HOLDER</Text>
              <Text style={styles.cardFieldVal}>{(consumer?.name || 'MEMBER').toUpperCase()}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.cardFieldLabel}>PURCHASE CAP (LTV {ltv.ltvPercent}%)</Text>
              <Text style={[styles.cardFieldVal, { color: COLORS.gold }]}>
                {formatCurrency(ltv.usableLimit)}
              </Text>
            </View>
          </View>
        </LinearGradient>

        {/* Suspended Alert Box */}
        {isSuspended && (
          <View style={styles.suspendedBox}>
            <Ban size={20} color={COLORS.amberLight} />
            <View style={{ flex: 1 }}>
              <Text style={styles.suspendedTitle}>Privilege Card Temporarily Suspended</Text>
              <Text style={styles.suspendedText}>
                New EMI financing plans are blocked until store administration reactivates your card. Existing dues can still be paid normally.
              </Text>
            </View>
          </View>
        )}

        {/* Approved / Suspended Limit Details */}
        {(isApproved || isSuspended) && (
          <View style={styles.statsCard}>
            <Text style={styles.blockTitle}>LTV Limit &amp; Credit Breakdown</Text>
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Sanctioned Card Limit</Text>
              <Text style={styles.statValWhite}>{formatCurrency(ltv.cardLimit)}</Text>
            </View>
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Admin LTV Usage %</Text>
              <Text style={styles.statValSky}>{ltv.ltvPercent}% Purchase Allowed</Text>
            </View>
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Usable Purchase Cap</Text>
              <Text style={styles.statValGold}>{formatCurrency(ltv.usableLimit)}</Text>
            </View>
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Active EMI Balance Used</Text>
              <Text style={styles.statValWhite}>{formatCurrency(ltv.usedAmount)}</Text>
            </View>
            <View style={[styles.statRow, { borderBottomWidth: 0 }]}>
              <Text style={styles.statLabel}>Available to Spend</Text>
              <Text style={styles.statValGreen}>{formatCurrency(ltv.availableCredit)}</Text>
            </View>
          </View>
        )}

        {/* Pending Review Card */}
        {isPending && activeRequest && (
          <View style={styles.pendingBox}>
            <Clock size={22} color={COLORS.sky} />
            <View style={{ flex: 1 }}>
              <Text style={styles.pendingTitle}>Application Under Verification</Text>
              <Text style={styles.pendingText}>
                Ref: {activeRequest.referenceNumber} • Submitted {formatDisplayDate(activeRequest.createdAt)}
              </Text>
            </View>
          </View>
        )}

        {/* Benefits + Apply CTA when Not Approved & Not Pending */}
        {!isApproved && !isPending && !isSuspended && !loading && (
          <View style={styles.applyCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Sparkles size={17} color={COLORS.gold} />
              <Text style={styles.blockTitle}>{primaryCardType.name} Benefits</Text>
            </View>
            {(primaryCardType.features || []).map((f, i) => (
              <View key={i} style={styles.benefitRow}>
                <Check size={14} color={COLORS.successLight} />
                <Text style={styles.benefitText}>{f}</Text>
              </View>
            ))}
            <GoldButton
              title="Apply for AKR EMI Privilege Card"
              onPress={() => setApplyModalOpen(true)}
              icon={<ShieldCheck size={16} color="#000" />}
              style={{ marginTop: 14 }}
            />
          </View>
        )}
      </ScrollView>

      <CardApplicationModal
        card={primaryCardType}
        visible={applyModalOpen}
        onClose={() => setApplyModalOpen(false)}
        onSuccess={() => {
          updateConsumer({ cardStatus: 'pending' });
          loadData(true);
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 18, paddingBottom: 32 },
  pageTitle: { color: '#FFF', fontSize: 22, fontWeight: '800' },
  pageSub: { color: COLORS.textMuted, fontSize: 12, marginTop: 3, marginBottom: 16 },
  cardFace: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    minHeight: 185,
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardBrand: { color: COLORS.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1.4 },
  cardNum: { color: '#FFF', fontSize: 19, fontWeight: '700', letterSpacing: 2.2, marginVertical: 18 },
  cardBottomRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  cardFieldLabel: { color: COLORS.textMuted, fontSize: 9, fontWeight: '700', letterSpacing: 0.7 },
  cardFieldVal: { color: '#FFF', fontSize: 13, fontWeight: '800', marginTop: 2 },
  suspendedBox: {
    flexDirection: 'row',
    gap: 12,
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: 'rgba(120,53,15,0.3)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.45)',
    marginBottom: 16,
  },
  suspendedTitle: { color: COLORS.amberLight, fontSize: 13, fontWeight: '800' },
  suspendedText: { color: COLORS.textSecondary, fontSize: 12, marginTop: 3, lineHeight: 17 },
  statsCard: {
    borderRadius: RADII.card,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    marginBottom: 16,
  },
  blockTitle: { color: '#FFF', fontSize: 14, fontWeight: '800', marginBottom: 10 },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  statLabel: { color: COLORS.textMuted, fontSize: 12 },
  statValWhite: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  statValSky: { color: COLORS.sky, fontSize: 13, fontWeight: '700' },
  statValGold: { color: COLORS.gold, fontSize: 13, fontWeight: '800' },
  statValGreen: { color: COLORS.successLight, fontSize: 14, fontWeight: '900' },
  pendingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: RADII.card,
    backgroundColor: 'rgba(14,116,144,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.35)',
    marginBottom: 16,
  },
  pendingTitle: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  pendingText: { color: COLORS.sky, fontSize: 11, marginTop: 3 },
  applyCard: {
    borderRadius: RADII.card,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 16,
  },
  benefitRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  benefitText: { color: COLORS.textSecondary, fontSize: 12 },
});
