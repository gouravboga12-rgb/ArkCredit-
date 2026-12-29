import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { WebView } from 'react-native-webview';
import { AlertTriangle, ArrowLeft, CheckCircle2, Lock, ShieldCheck, X } from 'lucide-react-native';
import { mobileApi } from '../core/api';
import { RAZORPAY_KEY_ID } from '../core/config';
import { realtimeBus } from '../core/events';
import { useMobileStore } from '../core/store';
import {
  DuesPlan,
  calculatePlanOverdue,
  formatCurrency,
  formatDisplayDate,
} from '../core/shared';
import { GoldButton } from '../components/Buttons';
import { InputField } from '../components/InputField';
import { AppStackParamList } from '../navigation/types';
import { COLORS, RADII } from '../theme/colors';

type Props = NativeStackScreenProps<AppStackParamList, 'PayDues'>;

export const PayDuesScreen: React.FC<Props> = ({ navigation, route }) => {
  const consumer = useMobileStore((s) => s.consumerSession?.consumer);
  const initialPlanId = route.params?.planId;

  const [plans, setPlans] = useState<DuesPlan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>(initialPlanId || 'all');
  const [paymentOption, setPaymentOption] = useState<'mandatory' | 'full' | 'custom'>('mandatory');
  const [customDigits, setCustomDigits] = useState('');
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);

  // Razorpay WebView Checkout Modal
  const [checkoutHtml, setCheckoutHtml] = useState<string | null>(null);
  const [pendingPayAmount, setPendingPayAmount] = useState<number>(0);

  const loadDues = useCallback(async () => {
    setLoading(true);
    try {
      const dues = await mobileApi.getDues();
      const active = (dues.plans || []).filter((p) => p.outstandingAmount > 0);
      setPlans(active);
      if (initialPlanId && active.some((p) => p.id === initialPlanId)) {
        setSelectedPlanId(initialPlanId);
      } else if (active.length === 1) {
        setSelectedPlanId(active[0].id);
      } else {
        setSelectedPlanId('all');
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to load EMI plans.');
    } finally {
      setLoading(false);
    }
  }, [initialPlanId]);

  useEffect(() => {
    loadDues();
  }, [loadDues]);

  const activeSelection = useMemo(() => {
    const targetPlans =
      selectedPlanId === 'all' ? plans : plans.filter((p) => p.id === selectedPlanId);

    const overdueInfos = targetPlans.map((p) => ({ plan: p, info: calculatePlanOverdue(p) }));
    const hasOverdue = overdueInfos.some((x) => x.info.isOverdue);

    const totalOutstanding = targetPlans.reduce((s, p) => s + (Number(p.outstandingAmount) || 0), 0);
    const totalLateFee = overdueInfos.reduce((s, x) => s + x.info.lateFee, 0);
    const totalPayableWithFee = totalOutstanding + totalLateFee;

    const mandatoryAmount = hasOverdue
      ? overdueInfos.reduce(
          (s, x) => s + (x.info.isOverdue ? x.info.mandatoryOverduePayable : x.plan.emiAmount || 0),
          0
        )
      : targetPlans.reduce((s, p) => s + (p.emiAmount || p.outstandingAmount || 0), 0);

    const maxWeeksMissed = overdueInfos.reduce((m, x) => Math.max(m, x.info.missedWeeks), 0);

    return {
      targetPlans,
      hasOverdue,
      maxWeeksMissed,
      totalLateFee,
      totalOutstanding,
      totalPayableWithFee,
      mandatoryAmount: Math.min(mandatoryAmount, totalPayableWithFee),
      planTitle:
        targetPlans.length === 1
          ? targetPlans[0].title
          : `All Active EMI Plans (${targetPlans.length})`,
    };
  }, [plans, selectedPlanId]);

  const resolvedPayAmount = useMemo(() => {
    if (paymentOption === 'full') return activeSelection.totalPayableWithFee;
    if (paymentOption === 'custom') return Number(customDigits) || 0;
    return activeSelection.mandatoryAmount;
  }, [paymentOption, customDigits, activeSelection]);

  const startRazorpayCheckout = async () => {
    if (plans.length === 0) return;
    if (resolvedPayAmount <= 0) {
      return Alert.alert('Invalid Amount', 'Please enter a valid payment amount greater than ₹0.');
    }
    if (resolvedPayAmount > activeSelection.totalPayableWithFee) {
      return Alert.alert(
        'Amount Too High',
        `Cannot exceed total payable ${formatCurrency(activeSelection.totalPayableWithFee)}.`
      );
    }
    if (activeSelection.hasOverdue && resolvedPayAmount < activeSelection.mandatoryAmount) {
      return Alert.alert(
        'Overdue Payment Required',
        `Minimum mandatory overdue amount is ${formatCurrency(activeSelection.mandatoryAmount)}.`
      );
    }

    try {
      setPaying(true);
      const order = await mobileApi.createRazorpayOrder({
        planId: selectedPlanId,
        amount: resolvedPayAmount,
      });

      const rzpKey = order.keyId || RAZORPAY_KEY_ID;
      const html = `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body { background: #0B0B0C; color: #fff; font-family: sans-serif; display:flex; align-items:center; justify-content:center; height:100vh; margin:0; }
    .msg { text-align:center; color:#D4AF37; font-weight:700; font-size:15px; }
  </style>
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
</head>
<body>
  <div class="msg">Opening Secure Razorpay Checkout...</div>
  <script>
    (function() {
      var options = {
        key: ${JSON.stringify(rzpKey)},
        amount: ${Number(order.amount)},
        currency: ${JSON.stringify(order.currency || 'INR')},
        name: "AKR Credit Capital",
        description: ${JSON.stringify(activeSelection.planTitle)},
        order_id: ${JSON.stringify(order.orderId)},
        prefill: {
          name: ${JSON.stringify(consumer?.name || '')},
          email: ${JSON.stringify(consumer?.email || '')},
          contact: ${JSON.stringify(consumer?.mobile || '')}
        },
        theme: { color: "#D4AF37" },
        handler: function (response) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'SUCCESS', payload: response }));
        },
        modal: {
          ondismiss: function () {
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'DISMISS' }));
          }
        }
      };
      var rzp = new Razorpay(options);
      rzp.on('payment.failed', function (resp) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'FAILED', error: resp.error && resp.error.description }));
      });
      rzp.open();
    })();
  </script>
</body>
</html>`;

      setPendingPayAmount(resolvedPayAmount);
      setCheckoutHtml(html);
    } catch (err: any) {
      Alert.alert('Checkout Error', err?.message || 'Unable to start Razorpay checkout.');
      setPaying(false);
    }
  };

  const handleWebViewMessage = async (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'DISMISS') {
        setCheckoutHtml(null);
        setPaying(false);
        return;
      }
      if (msg.type === 'FAILED') {
        setCheckoutHtml(null);
        setPaying(false);
        Alert.alert('Payment Failed', msg.error || 'Payment could not be completed.');
        return;
      }
      if (msg.type === 'SUCCESS' && msg.payload) {
        setCheckoutHtml(null);
        const verification = await mobileApi.verifyRazorpayPayment({
          razorpay_order_id: msg.payload.razorpay_order_id,
          razorpay_payment_id: msg.payload.razorpay_payment_id,
          razorpay_signature: msg.payload.razorpay_signature,
          planId: selectedPlanId,
          amount: pendingPayAmount,
          mode: 'UPI',
        });

        realtimeBus.emit('PAYMENT_RECEIVED', { amount: pendingPayAmount });
        realtimeBus.emit('DUES_UPDATED', { planId: selectedPlanId });
        setPaying(false);

        navigation.replace('Receipt', { paymentId: verification.paymentId || verification.transactionRef });
      }
    } catch (err: any) {
      setCheckoutHtml(null);
      setPaying(false);
      Alert.alert('Verification Error', err?.message || 'Could not verify payment.');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <ArrowLeft size={18} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Pay EMI Dues</Text>
        <View style={{ width: 34 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {loading ? (
          <ActivityIndicator size="large" color={COLORS.gold} style={{ marginTop: 40 }} />
        ) : plans.length === 0 ? (
          <View style={styles.emptyBox}>
            <ShieldCheck size={44} color={COLORS.successLight} />
            <Text style={styles.emptyTitle}>All Dues Are Cleared!</Text>
            <Text style={styles.emptySub}>You have no pending EMI installments right now.</Text>
          </View>
        ) : (
          <>
            {/* Plan Selector */}
            {plans.length > 1 && (
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>1. SELECT EMI PLAN</Text>
                <TouchableOpacity
                  onPress={() => setSelectedPlanId('all')}
                  style={[styles.planOption, selectedPlanId === 'all' && styles.planOptionActive]}
                >
                  <Text style={styles.planTitle}>Pay All Active Plans ({plans.length})</Text>
                  <Text style={styles.planAmt}>
                    {formatCurrency(plans.reduce((s, p) => s + p.outstandingAmount + (p.overdueAmount || 0), 0))}
                  </Text>
                </TouchableOpacity>
                {plans.map((p) => {
                  const info = calculatePlanOverdue(p);
                  return (
                    <TouchableOpacity
                      key={p.id}
                      onPress={() => setSelectedPlanId(p.id)}
                      style={[styles.planOption, selectedPlanId === p.id && styles.planOptionActive]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.planTitle}>{p.title}</Text>
                        <Text style={styles.planMeta}>
                          Ref: {p.referenceNumber} • Next: {p.nextEmiDate ? formatDisplayDate(p.nextEmiDate) : 'N/A'}
                          {info.isOverdue ? ` • ${info.missedWeeks} wk delayed` : ''}
                        </Text>
                      </View>
                      <Text style={styles.planAmt}>{formatCurrency(p.outstandingAmount)}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* Overdue Notice */}
            {activeSelection.hasOverdue && (
              <View style={styles.overdueBanner}>
                <AlertTriangle size={18} color={COLORS.dangerLight} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.overdueTitle}>
                    Overdue Settlement ({activeSelection.maxWeeksMissed} wk delayed)
                  </Text>
                  <Text style={styles.overdueText}>
                    Mandatory overdue amount: {formatCurrency(activeSelection.mandatoryAmount)}
                    {activeSelection.totalLateFee > 0
                      ? ` (includes ${formatCurrency(activeSelection.totalLateFee)} late fee)`
                      : ''}
                    .
                  </Text>
                </View>
              </View>
            )}

            {/* Payment Option Selector */}
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>2. CHOOSE AMOUNT</Text>

              <TouchableOpacity
                onPress={() => setPaymentOption('mandatory')}
                style={[styles.amtChoice, paymentOption === 'mandatory' && styles.amtChoiceActive]}
              >
                <View>
                  <Text style={styles.amtTitle}>
                    {activeSelection.hasOverdue ? 'Mandatory Overdue Due' : 'Current Weekly EMI'}
                  </Text>
                  <Text style={styles.amtSub}>Clears delayed weeks &amp; late fees first</Text>
                </View>
                <Text style={styles.amtVal}>{formatCurrency(activeSelection.mandatoryAmount)}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setPaymentOption('full')}
                style={[styles.amtChoice, paymentOption === 'full' && styles.amtChoiceActive]}
              >
                <View>
                  <Text style={styles.amtTitle}>Full Settlement</Text>
                  <Text style={styles.amtSub}>Closes selected EMI balance completely</Text>
                </View>
                <Text style={[styles.amtVal, { color: COLORS.successLight }]}>
                  {formatCurrency(activeSelection.totalPayableWithFee)}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setPaymentOption('custom')}
                style={[styles.amtChoice, paymentOption === 'custom' && styles.amtChoiceActive]}
              >
                <View>
                  <Text style={styles.amtTitle}>Custom Amount</Text>
                  <Text style={styles.amtSub}>Enter exact ₹ amount</Text>
                </View>
                <CheckCircle2
                  size={18}
                  color={paymentOption === 'custom' ? COLORS.gold : COLORS.textDim}
                />
              </TouchableOpacity>

              {paymentOption === 'custom' && (
                <InputField
                  label={`Enter Amount (Max ${formatCurrency(activeSelection.totalPayableWithFee)})`}
                  placeholder={String(activeSelection.mandatoryAmount)}
                  keyboardType="numeric"
                  value={customDigits}
                  onChangeText={(t) => setCustomDigits(t.replace(/[^0-9]/g, ''))}
                />
              )}
            </View>

            <GoldButton
              title={`Pay ${formatCurrency(resolvedPayAmount)} via Razorpay`}
              onPress={startRazorpayCheckout}
              loading={paying}
              icon={<Lock size={15} color="#000" />}
            />
          </>
        )}
      </ScrollView>

      {/* Razorpay WebView Modal */}
      <Modal
        visible={!!checkoutHtml}
        animationType="slide"
        onRequestClose={() => {
          setCheckoutHtml(null);
          setPaying(false);
        }}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: '#0B0B0C' }}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Razorpay Secure Checkout</Text>
            <TouchableOpacity
              onPress={() => {
                setCheckoutHtml(null);
                setPaying(false);
              }}
            >
              <X size={20} color="#FFF" />
            </TouchableOpacity>
          </View>
          {checkoutHtml ? (
            <WebView
              originWhitelist={['*']}
              source={{ html: checkoutHtml }}
              onMessage={handleWebViewMessage}
              javaScriptEnabled
              domStorageEnabled
              startInLoadingState
              renderLoading={() => (
                <ActivityIndicator
                  size="large"
                  color={COLORS.gold}
                  style={{ position: 'absolute', top: '45%', alignSelf: 'center' }}
                />
              )}
            />
          ) : null}
        </SafeAreaView>
      </Modal>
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
  scroll: { padding: 18, paddingBottom: 36 },
  emptyBox: { alignItems: 'center', paddingTop: 80 },
  emptyTitle: { color: '#FFF', fontSize: 17, fontWeight: '800', marginTop: 14 },
  emptySub: { color: COLORS.textMuted, fontSize: 12, marginTop: 4 },
  section: { marginBottom: 18 },
  sectionLabel: { color: COLORS.gold, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 10 },
  planOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 13,
    borderRadius: RADII.button,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 8,
  },
  planOptionActive: { borderColor: COLORS.gold, backgroundColor: 'rgba(212,175,55,0.1)' },
  planTitle: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  planMeta: { color: COLORS.textMuted, fontSize: 10, marginTop: 2 },
  planAmt: { color: COLORS.gold, fontSize: 14, fontWeight: '800' },
  overdueBanner: {
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    borderRadius: RADII.button,
    backgroundColor: 'rgba(127,29,29,0.35)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.45)',
    marginBottom: 16,
  },
  overdueTitle: { color: COLORS.dangerLight, fontSize: 12, fontWeight: '800' },
  overdueText: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2, lineHeight: 16 },
  amtChoice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: RADII.button,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 8,
  },
  amtChoiceActive: { borderColor: COLORS.gold, backgroundColor: 'rgba(212,175,55,0.08)' },
  amtTitle: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  amtSub: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  amtVal: { color: COLORS.gold, fontSize: 15, fontWeight: '900' },
});
