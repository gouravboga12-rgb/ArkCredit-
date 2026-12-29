import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { ArrowLeft, CheckCircle2, Download, Share2 } from 'lucide-react-native';
import { mobileApi } from '../core/api';
import { useMobileStore } from '../core/store';
import { Payment, formatCurrency, formatDateTimeIST } from '../core/shared';
import { GoldButton } from '../components/Buttons';
import { AppStackParamList } from '../navigation/types';
import { COLORS, RADII } from '../theme/colors';

type Props = NativeStackScreenProps<AppStackParamList, 'Receipt'>;

export const ReceiptScreen: React.FC<Props> = ({ navigation, route }) => {
  const consumer = useMobileStore((s) => s.consumerSession?.consumer);
  const [payment, setPayment] = useState<Payment | null>(route.params?.payment || null);
  const [loading, setLoading] = useState(!route.params?.payment);
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (!payment && route.params?.paymentId) {
      mobileApi
        .getPaymentReceipt(route.params.paymentId)
        .then((p) => setPayment(p))
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, [payment, route.params?.paymentId]);

  const handleDownloadPdf = async () => {
    if (!payment) return;
    try {
      setPrinting(true);
      const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: Arial, sans-serif; padding: 28px; color: #111; }
    .box { border: 2px solid #D4AF37; border-radius: 12px; padding: 24px; }
    .brand { color: #9A7B16; font-size: 20px; font-weight: bold; }
    .amt { font-size: 28px; font-weight: bold; color: #15803D; margin: 14px 0; }
    .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #eee; font-size: 13px; }
    .label { color: #666; }
    .val { font-weight: bold; }
  </style>
</head>
<body>
  <div class="box">
    <div class="brand">AKR CREDIT CAPITAL — OFFICIAL RECEIPT</div>
    <div class="amt">${formatCurrency(payment.amount)} PAID</div>
    <div class="row"><span class="label">Customer</span><span class="val">${consumer?.name || 'Valued Member'} (${consumer?.accountNumber || ''})</span></div>
    <div class="row"><span class="label">Plan</span><span class="val">${payment.planTitle || 'Weekly EMI'} ${payment.planReference ? `(${payment.planReference})` : ''}</span></div>
    <div class="row"><span class="label">Coverage</span><span class="val">${payment.installmentDescription || 'Weekly EMI'}</span></div>
    <div class="row"><span class="label">Transaction Ref</span><span class="val">${payment.transactionRef}</span></div>
    <div class="row"><span class="label">Receipt / UTR</span><span class="val">${payment.reference || '-'}</span></div>
    <div class="row"><span class="label">Mode</span><span class="val">${payment.mode}</span></div>
    <div class="row"><span class="label">Date (IST)</span><span class="val">${formatDateTimeIST(payment.createdAt)}</span></div>
  </div>
</body>
</html>`;
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: 'Share Payment Receipt PDF',
        });
      } else {
        Alert.alert('Saved', 'Receipt PDF generated cleanly.');
      }
    } catch (err: any) {
      Alert.alert('PDF Error', err?.message || 'Could not generate PDF receipt.');
    } finally {
      setPrinting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <ArrowLeft size={18} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Payment Receipt</Text>
        <View style={{ width: 34 }} />
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={COLORS.gold} style={{ marginTop: 48 }} />
      ) : !payment ? (
        <View style={{ padding: 24, alignItems: 'center' }}>
          <Text style={{ color: COLORS.textMuted }}>Receipt details unavailable.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.receiptCard}>
            <CheckCircle2 size={44} color={COLORS.successLight} />
            <Text style={styles.successLabel}>PAYMENT VERIFIED</Text>
            <Text style={styles.amountBig}>{formatCurrency(payment.amount)}</Text>
            <Text style={styles.planTag}>{payment.planTitle || 'Weekly EMI Repayment'}</Text>

            <View style={styles.divider} />

            <View style={styles.row}>
              <Text style={styles.k}>Customer</Text>
              <Text style={styles.v}>{consumer?.name || 'Member'}</Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.k}>Coverage</Text>
              <Text style={styles.v}>{payment.installmentDescription || 'Weekly EMI'}</Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.k}>Transaction Ref</Text>
              <Text style={styles.v}>{payment.transactionRef}</Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.k}>UTR / Receipt #</Text>
              <Text style={styles.v}>{payment.reference || '-'}</Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.k}>Payment Mode</Text>
              <Text style={styles.v}>{payment.mode}</Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.k}>Recorded By</Text>
              <Text style={styles.v}>
                {String(payment.source || '').startsWith('offline')
                  ? `Admin (${payment.recordedBy || 'Store'})`
                  : payment.recordedBy || 'Customer (Online)'}
              </Text>
            </View>
            <View style={[styles.row, { borderBottomWidth: 0 }]}>
              <Text style={styles.k}>Date &amp; Time</Text>
              <Text style={styles.v}>{formatDateTimeIST(payment.createdAt)}</Text>
            </View>
          </View>

          <GoldButton
            title="Download / Share PDF Receipt"
            onPress={handleDownloadPdf}
            loading={printing}
            icon={<Download size={16} color="#000" />}
          />
          <TouchableOpacity onPress={handleDownloadPdf} style={styles.shareLink}>
            <Share2 size={14} color={COLORS.gold} />
            <Text style={styles.shareText}>Share Receipt PDF</Text>
          </TouchableOpacity>
        </ScrollView>
      )}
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
  receiptCard: {
    borderRadius: RADII.card,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    padding: 20,
    alignItems: 'center',
    marginBottom: 18,
  },
  successLabel: { color: COLORS.successLight, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 8 },
  amountBig: { color: '#FFF', fontSize: 32, fontWeight: '900', marginTop: 6 },
  planTag: { color: COLORS.gold, fontSize: 13, fontWeight: '700', marginTop: 4 },
  divider: { width: '100%', height: 1, backgroundColor: COLORS.border, marginVertical: 16 },
  row: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  k: { color: COLORS.textMuted, fontSize: 12 },
  v: { color: '#FFF', fontSize: 12, fontWeight: '700', textAlign: 'right', maxWidth: '62%' },
  shareLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 14 },
  shareText: { color: COLORS.gold, fontSize: 12, fontWeight: '700' },
});
