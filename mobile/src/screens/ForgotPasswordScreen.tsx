import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AlertCircle, ArrowLeft, CheckCircle2, KeyRound, Lock, Mail, RefreshCw } from 'lucide-react-native';
import { mobileApi } from '../core/api';
import { AkrLogo } from '../components/AkrLogo';
import { GoldButton } from '../components/Buttons';
import { InputField } from '../components/InputField';
import { AuthStackParamList } from '../navigation/types';
import { COLORS, RADII } from '../theme/colors';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;

export const ForgotPasswordScreen: React.FC<Props> = ({ navigation }) => {
  const [step, setStep] = useState<'identifier' | 'otp' | 'new_password' | 'success'>('identifier');
  const [identifier, setIdentifier] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [resendTimer, setResendTimer] = useState(0);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const t = setInterval(() => setResendTimer((p) => p - 1), 1000);
    return () => clearInterval(t);
  }, [resendTimer]);

  const sendOtp = async () => {
    if (!identifier.trim()) {
      setError('Please enter your registered email, mobile, or account ID');
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const res = await mobileApi.forgotPassword(identifier.trim());
      setInfoMsg(res.message || `Verification code sent${res.emailMasked ? ` to ${res.emailMasked}` : ''}`);
      setStep('otp');
      setResendTimer(60);
    } catch (err: any) {
      setError(err?.message || 'Account not found');
    } finally {
      setLoading(false);
    }
  };

  const verifyOtp = async () => {
    if (otp.trim().length !== 6) {
      setError('Please enter the 6-digit verification code');
      return;
    }
    try {
      setLoading(true);
      setError(null);
      await mobileApi.verifyOtp(otp.trim(), identifier.trim(), 'forgot_password');
      setStep('new_password');
    } catch (err: any) {
      setError(err?.message || 'Invalid or expired OTP');
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async () => {
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    try {
      setLoading(true);
      setError(null);
      await mobileApi.resetPassword(identifier.trim(), newPassword, otp.trim());
      setStep('success');
    } catch (err: any) {
      setError(err?.message || 'Failed to reset password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            <TouchableOpacity onPress={() => navigation.navigate('Login')} style={styles.backBtn}>
              <ArrowLeft size={18} color="#FFF" />
            </TouchableOpacity>
            <AkrLogo size="sm" />
            <View style={{ width: 36 }} />
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <AlertCircle size={16} color={COLORS.dangerLight} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {infoMsg && step === 'otp' ? (
            <View style={styles.infoBox}>
              <CheckCircle2 size={16} color={COLORS.successLight} />
              <Text style={styles.infoText}>{infoMsg}</Text>
            </View>
          ) : null}

          {step === 'identifier' && (
            <View>
              <Text style={styles.title}>Forgot Password</Text>
              <Text style={styles.subtitle}>
                Enter your registered mobile number, email, or AKR account ID to receive a reset OTP.
              </Text>
              <InputField
                label="Account ID, Mobile or Email"
                placeholder="9876543210 or email@gmail.com"
                autoCapitalize="none"
                value={identifier}
                onChangeText={setIdentifier}
                leftIcon={<Mail size={17} color={COLORS.textMuted} />}
              />
              <GoldButton title="Send Verification Code" onPress={sendOtp} loading={loading} />
            </View>
          )}

          {step === 'otp' && (
            <View>
              <Text style={styles.title}>Verify Code</Text>
              <Text style={styles.subtitle}>Enter the 6-digit code sent to your email.</Text>
              <InputField
                label="6-Digit Code"
                placeholder="123456"
                keyboardType="numeric"
                maxLength={6}
                value={otp}
                onChangeText={(t) => setOtp(t.replace(/[^0-9]/g, ''))}
                leftIcon={<KeyRound size={17} color={COLORS.gold} />}
              />
              <GoldButton title="Verify Code" onPress={verifyOtp} loading={loading} />
              <TouchableOpacity disabled={resendTimer > 0 || loading} onPress={sendOtp} style={styles.resendRow}>
                <RefreshCw size={14} color={COLORS.gold} />
                <Text style={styles.resendText}>
                  {resendTimer > 0 ? `Resend in ${resendTimer}s` : 'Resend Code'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {step === 'new_password' && (
            <View>
              <Text style={styles.title}>Set New Password</Text>
              <Text style={styles.subtitle}>Choose a strong password for your account.</Text>
              <InputField
                label="New Password"
                placeholder="Min 6 characters"
                isPassword
                value={newPassword}
                onChangeText={setNewPassword}
                leftIcon={<Lock size={17} color={COLORS.textMuted} />}
              />
              <InputField
                label="Confirm Password"
                placeholder="Re-enter password"
                isPassword
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                leftIcon={<Lock size={17} color={COLORS.textMuted} />}
              />
              <GoldButton title="Reset Password" onPress={resetPassword} loading={loading} />
            </View>
          )}

          {step === 'success' && (
            <View style={{ alignItems: 'center', paddingTop: 32 }}>
              <CheckCircle2 size={56} color={COLORS.successLight} />
              <Text style={[styles.title, { marginTop: 16, textAlign: 'center' }]}>
                Password Reset Successfully!
              </Text>
              <Text style={[styles.subtitle, { textAlign: 'center' }]}>
                You can now sign in with your new password.
              </Text>
              <GoldButton
                title="Back to Sign In"
                onPress={() => navigation.navigate('Login')}
                style={{ width: '100%', marginTop: 16 }}
              />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { paddingHorizontal: 22, paddingTop: 12, paddingBottom: 32 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: '#FFF', fontSize: 24, fontWeight: '800', marginBottom: 6 },
  subtitle: { color: COLORS.textMuted, fontSize: 13, lineHeight: 19, marginBottom: 20 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: RADII.button,
    backgroundColor: 'rgba(127, 29, 29, 0.45)',
    borderColor: 'rgba(220, 38, 38, 0.5)',
    borderWidth: 1,
    marginBottom: 14,
  },
  errorText: { color: '#FCA5A5', fontSize: 12, flex: 1 },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: RADII.button,
    backgroundColor: 'rgba(6, 78, 59, 0.45)',
    borderColor: 'rgba(52, 211, 153, 0.4)',
    borderWidth: 1,
    marginBottom: 14,
  },
  infoText: { color: COLORS.successLight, fontSize: 12, flex: 1 },
  resendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 14 },
  resendText: { color: COLORS.gold, fontSize: 12, fontWeight: '700' },
});
