import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AlertTriangle, ArrowRight, Check, Clock, ShieldCheck } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  DuesPlan,
  calculatePlanOverdue,
  formatCurrency,
  formatDisplayDate,
} from '../core/shared';
import { COLORS, RADII } from '../theme/colors';

interface DuePaymentCardProps {
  plan: DuesPlan;
  onPayNow: (planId: string) => void;
}

export const DuePaymentCard: React.FC<DuePaymentCardProps> = ({ plan, onPayNow }) => {
  const overdueInfo = calculatePlanOverdue(plan);
  const isCleared = String(plan.status) === 'closed' || String(plan.status) === 'completed' || plan.outstandingAmount === 0;
  const isOverdue = !isCleared && overdueInfo.isOverdue;

  const displayDueDate = plan.nextEmiDate ? formatDisplayDate(plan.nextEmiDate) : 'On Schedule';
  const displayEmi = plan.emiAmount > 0 ? plan.emiAmount : plan.outstandingAmount;
  const paidEmis = Math.max(0, (plan.totalEmis || 0) - (plan.remainingEmis || 0));
  const partialPaid = Math.max(0, Number(plan.partialEmiPaid) || 0);

  return (
    <LinearGradient
      colors={isOverdue ? ['#221010', '#150D0D'] : ['#18181D', '#121215']}
      style={[
        styles.card,
        { borderColor: isOverdue ? 'rgba(239, 68, 68, 0.5)' : 'rgba(39, 39, 42, 0.9)' },
      ]}
    >
      {/* Top Header */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <View style={styles.titleWrap}>
            <Text style={styles.title}>{plan.title || 'EMI Payment'}</Text>
            {isOverdue && (
              <View style={styles.missedPill}>
                <Text style={styles.missedText}>
                  {overdueInfo.missedWeeks} {overdueInfo.missedWeeks === 1 ? 'wk' : 'wks'} missed
                </Text>
              </View>
            )}
          </View>
          <Text style={styles.refText}>Ref: {plan.referenceNumber}</Text>
        </View>

        {isCleared ? (
          <View style={[styles.statusBadge, styles.clearBadge]}>
            <ShieldCheck size={12} color={COLORS.successLight} />
            <Text style={[styles.statusText, { color: COLORS.successLight }]}>CLEARED</Text>
          </View>
        ) : isOverdue ? (
          <View style={[styles.statusBadge, styles.overdueBadge]}>
            <AlertTriangle size={12} color={COLORS.dangerLight} />
            <Text style={[styles.statusText, { color: COLORS.dangerLight }]}>OVERDUE</Text>
          </View>
        ) : (
          <View style={[styles.statusBadge, styles.scheduleBadge]}>
            <Clock size={12} color={COLORS.amberLight} />
            <Text style={[styles.statusText, { color: COLORS.amberLight }]}>ON SCHEDULE</Text>
          </View>
        )}
      </View>

      {/* Middle Section */}
      <View style={styles.midRow}>
        <View>
          <Text style={styles.metaLabel}>Due Date</Text>
          <Text style={styles.dueDate}>{displayDueDate}</Text>
        </View>

        <View
          style={[
            styles.centerCircle,
            isOverdue ? styles.centerDanger : styles.centerOk,
          ]}
        >
          {isOverdue ? (
            <AlertTriangle size={16} color={COLORS.dangerLight} />
          ) : (
            <Check size={16} color={COLORS.successLight} />
          )}
        </View>

        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.metaLabel}>
            {isOverdue
              ? `Delayed EMI (${overdueInfo.missedWeeks} wk)${overdueInfo.lateFee > 0 ? ' + Fee' : ''}`
              : 'Weekly Payment'}
          </Text>
          <Text style={styles.payAmount}>
            {formatCurrency(isOverdue ? overdueInfo.mandatoryOverduePayable : displayEmi)}
          </Text>
          {overdueInfo.lateFee > 0 && (
            <Text style={styles.feeSubtext}>
              {formatCurrency(overdueInfo.overdueEmiTotal)} + {formatCurrency(overdueInfo.lateFee)} fee
            </Text>
          )}
          {partialPaid > 0 && (
            <Text style={styles.partialSubtext}>
              ({formatCurrency(partialPaid)} paid partially)
            </Text>
          )}
        </View>
      </View>

      {/* Bottom Footer */}
      <View style={styles.footerRow}>
        <View>
          <Text style={styles.totalLabel}>TOTAL OUTSTANDING</Text>
          <Text style={styles.totalVal}>{formatCurrency(plan.outstandingAmount)}</Text>
          <Text style={styles.weeksText}>
            {paidEmis}/{plan.totalEmis} Weeks Paid
          </Text>
        </View>

        {plan.outstandingAmount > 0 ? (
          <TouchableOpacity activeOpacity={0.85} onPress={() => onPayNow(plan.id)}>
            <LinearGradient
              colors={[COLORS.goldLight, COLORS.gold, COLORS.goldDark]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.payBtn}
            >
              <Text style={styles.payBtnText}>Pay Now</Text>
              <ArrowRight size={14} color="#000" strokeWidth={2.5} />
            </LinearGradient>
          </TouchableOpacity>
        ) : (
          <View style={styles.clearedChip}>
            <Text style={styles.clearedChipText}>Cleared ✓</Text>
          </View>
        )}
      </View>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  titleWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  missedPill: {
    backgroundColor: 'rgba(127, 29, 29, 0.7)',
    borderColor: 'rgba(185, 28, 28, 0.6)',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  missedText: {
    color: '#FCA5A5',
    fontSize: 10,
    fontWeight: '700',
  },
  refText: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  clearBadge: {
    backgroundColor: 'rgba(46, 158, 91, 0.14)',
    borderColor: 'rgba(52, 211, 153, 0.3)',
  },
  overdueBadge: {
    backgroundColor: 'rgba(214, 69, 69, 0.16)',
    borderColor: 'rgba(248, 113, 113, 0.4)',
  },
  scheduleBadge: {
    backgroundColor: 'rgba(224, 165, 38, 0.14)',
    borderColor: 'rgba(251, 191, 36, 0.3)',
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  midRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(39, 39, 42, 0.8)',
    marginVertical: 6,
  },
  metaLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginBottom: 2,
  },
  dueDate: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '800',
  },
  centerCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerDanger: {
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    borderColor: 'rgba(239, 68, 68, 0.5)',
  },
  centerOk: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    borderColor: 'rgba(16, 185, 129, 0.4)',
  },
  payAmount: {
    color: COLORS.textPrimary,
    fontSize: 17,
    fontWeight: '900',
  },
  feeSubtext: {
    color: COLORS.dangerLight,
    fontSize: 10,
    fontWeight: '600',
    marginTop: 1,
  },
  partialSubtext: {
    color: COLORS.amberLight,
    fontSize: 10,
    fontWeight: '600',
    marginTop: 1,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
  },
  totalLabel: {
    color: COLORS.textMuted,
    fontSize: 9,
    letterSpacing: 0.8,
  },
  totalVal: {
    color: COLORS.gold,
    fontSize: 13,
    fontWeight: '800',
    marginTop: 1,
  },
  weeksText: {
    color: COLORS.textMuted,
    fontSize: 10,
    marginTop: 2,
  },
  payBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  payBtnText: {
    color: '#000',
    fontSize: 12,
    fontWeight: '800',
  },
  clearedChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  clearedChipText: {
    color: COLORS.successLight,
    fontSize: 12,
    fontWeight: '700',
  },
});
