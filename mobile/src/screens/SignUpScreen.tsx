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
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  User,
} from 'lucide-react-native';
import { mobileApi } from '../core/api';
import { GOOGLE_CLIENT_ID } from '../core/config';
import { syncConsumerSocketRooms } from '../core/socket';
import { useMobileStore } from '../core/store';
import { GoogleProfileInfo } from '../core/shared';
import { AkrLogo } from '../components/AkrLogo';
import { GoldButton } from '../components/Buttons';
import { InputField } from '../components/InputField';
import { registerForExpoPushNotificationsAsync } from '../services/notifications';
import { AuthStackParamList } from '../navigation/types';
import { COLORS, RADII } from '../theme/colors';

WebBrowser.maybeCompleteAuthSession();

type Props = NativeStackScreenProps<AuthStackParamList, 'SignUp'>;

export const SignUpScreen: React.FC<Props> = ({ navigation, route }) => {
  const setConsumerSession = useMobileStore((s) => s.setConsumerSession);
  const routeParams = route.params;

  const [fullName, setFullName] = useState(routeParams?.googleProfile?.name || '');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState(routeParams?.googleProfile?.email || '');
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(true);

  const [googleProfile, setGoogleProfile] = useState<GoogleProfileInfo | null>(
    routeParams?.googleProfile || null
  );
  const [googleToken, setGoogleToken] = useState<{ accessToken?: string; credential?: string } | null>(
    routeParams?.googleToken || null
  );
  const [fromGoogleLogin, setFromGoogleLogin] = useState(
    Boolean(routeParams?.fromGoogleLogin && routeParams?.googleProfile)
  );

  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [otp, setOtp] = useState('');
  const [resendTimer, setResendTimer] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [request, response, promptAsync] = Google.useAuthRequest({
    clientId: GOOGLE_CLIENT_ID,
    androidClientId: GOOGLE_CLIENT_ID,
    iosClientId: GOOGLE_CLIENT_ID,
  });

  useEffect(() => {
    if (resendTimer <= 0) return;
    const t = setInterval(() => setResendTimer((p) => p - 1), 1000);
    return () => clearInterval(t);
  }, [resendTimer]);

  useEffect(() => {
    if (response?.type === 'success' && response.authentication?.accessToken) {
      handleGoogleCheck(response.authentication.accessToken);
    }
  }, [response]);

  const finishAuth = (session: any) => {
    setConsumerSession(session);
    syncConsumerSocketRooms();
    registerForExpoPushNotificationsAsync().catch(() => {});
  };

  const handleGoogleCheck = async (accessToken: string) => {
    try {
      setLoading(true);
      setError(null);
      const check = await mobileApi.checkGoogleAccount({ accessToken });
      if (!check.isNewUser) {
        const session = await mobileApi.loginWithGoogle({ accessToken });
        finishAuth(session);
        return;
      }
      setGoogleProfile(check.googleProfile);
      setGoogleToken({ accessToken });
      setFromGoogleLogin(true);
      setFullName(check.googleProfile.name || '');
      setEmail(check.googleProfile.email || '');
    } catch (err: any) {
      setError(err?.message || 'Google verification failed');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateAccount = async () => {
    setError(null);
    const cleanedMobile = mobile.replace(/\D/g, '');
    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (cleanedMobile.length !== 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!email.trim().includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!agreeTerms) {
      setError('Please accept the Terms & Privacy Policy.');
      return;
    }

    try {
      setLoading(true);
      if (googleProfile && googleToken) {
        const session = await mobileApi.registerWithGoogle({
          ...googleToken,
          fullName: fullName.trim(),
          mobile: cleanedMobile,
          email: googleProfile.email,
          password,
          address: address.trim(),
        });
        finishAuth(session);
      } else {
        await mobileApi.sendSignUpOtp({
          fullName: fullName.trim(),
          mobile: cleanedMobile,
          email: email.trim().toLowerCase(),
        });
        setIsVerifyingOtp(true);
        setResendTimer(60);
      }
    } catch (err: any) {
      setError(err?.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (otp.trim().length !== 6) {
      setError('Please enter the 6-digit email OTP.');
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const session = await mobileApi.verifySignUpAndCreate({
        fullName: fullName.trim(),
        mobile: mobile.replace(/\D/g, ''),
        email: email.trim().toLowerCase(),
        password,
        address: address.trim(),
        otp: otp.trim(),
      });
      finishAuth(session);
    } catch (err: any) {
      setError(err?.message || 'Invalid or expired OTP');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
              <ArrowLeft size={18} color="#FFF" />
            </TouchableOpacity>
            <AkrLogo size="sm" />
            <View style={{ width: 36 }} />
          </View>

          <Text style={styles.heading}>
            {isVerifyingOtp ? 'Verify Email OTP' : fromGoogleLogin ? 'Complete Your Account' : 'Create Account'}
          </Text>
          <Text style={styles.subheading}>
            {isVerifyingOtp
              ? `Enter the 6-digit code sent to ${email}`
              : fromGoogleLogin
              ? 'Your Google email is verified. Enter your mobile number and password to finish.'
              : 'Join AKR Credit Capital for 0% interest weekly store financing.'}
          </Text>

          {googleProfile && !isVerifyingOtp ? (
            <View style={styles.googleVerifiedBanner}>
              <CheckCircle2 size={16} color={COLORS.successLight} />
              <Text style={styles.googleBannerText}>
                Google Verified: {googleProfile.email} (SMTP OTP skipped)
              </Text>
            </View>
          ) : null}

          {error ? (
            <View style={styles.errorBox}>
              <AlertCircle size={16} color={COLORS.dangerLight} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {isVerifyingOtp ? (
            <View>
              <InputField
                label="6-Digit Email OTP"
                placeholder="123456"
                keyboardType="numeric"
                maxLength={6}
                value={otp}
                onChangeText={(t) => setOtp(t.replace(/[^0-9]/g, ''))}
                leftIcon={<KeyRound size={17} color={COLORS.gold} />}
              />
              <GoldButton title="Verify & Create Account" onPress={handleVerifyOtp} loading={loading} />
              <TouchableOpacity
                disabled={resendTimer > 0 || loading}
                onPress={handleCreateAccount}
                style={styles.resendBtn}
              >
                <RefreshCw size={14} color={COLORS.gold} />
                <Text style={styles.resendText}>
                  {resendTimer > 0 ? `Resend OTP in ${resendTimer}s` : 'Resend OTP'}
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View>
              <InputField
                label="Full Name *"
                placeholder="e.g. Suresh Reddy"
                value={fullName}
                onChangeText={setFullName}
                leftIcon={<User size={17} color={COLORS.textMuted} />}
              />
              <InputField
                label="Mobile Number (10 Digits) *"
                placeholder="9876543210"
                keyboardType="phone-pad"
                maxLength={10}
                value={mobile}
                onChangeText={(t) => setMobile(t.replace(/[^0-9]/g, ''))}
                leftIcon={<Phone size={17} color={COLORS.textMuted} />}
              />
              <InputField
                label="Email Address *"
                placeholder="you@gmail.com"
                keyboardType="email-address"
                autoCapitalize="none"
                editable={!googleProfile}
                value={email}
                onChangeText={setEmail}
                leftIcon={<Mail size={17} color={COLORS.textMuted} />}
              />
              <InputField
                label="Address (Optional)"
                placeholder="City / Store Location"
                value={address}
                onChangeText={setAddress}
                leftIcon={<MapPin size={17} color={COLORS.textMuted} />}
              />
              <InputField
                label="Password *"
                placeholder="Min 6 characters"
                isPassword
                value={password}
                onChangeText={setPassword}
                leftIcon={<Lock size={17} color={COLORS.textMuted} />}
              />
              <InputField
                label="Confirm Password *"
                placeholder="Re-enter password"
                isPassword
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                leftIcon={<Lock size={17} color={COLORS.textMuted} />}
              />

              <TouchableOpacity
                onPress={() => setAgreeTerms(!agreeTerms)}
                style={styles.termsRow}
                activeOpacity={0.8}
              >
                <View style={[styles.checkbox, agreeTerms && styles.checkboxChecked]}>
                  {agreeTerms ? <Text style={{ color: '#000', fontWeight: '900', fontSize: 11 }}>✓</Text> : null}
                </View>
                <Text style={styles.termsText}>
                  I agree to AKR Credit Capital Terms of Service and Privacy Policy.
                </Text>
              </TouchableOpacity>

              <GoldButton
                title={googleProfile ? 'Complete Registration' : 'Continue & Send OTP'}
                onPress={handleCreateAccount}
                loading={loading}
              />

              {!googleProfile && request ? (
                <TouchableOpacity
                  onPress={() => promptAsync()}
                  style={styles.googleSignupBtn}
                >
                  <Text style={styles.googleG}>G</Text>
                  <Text style={styles.googleSignupText}>Sign up faster with Google</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { paddingHorizontal: 22, paddingTop: 12, paddingBottom: 36 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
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
  heading: { color: '#FFF', fontSize: 24, fontWeight: '800' },
  subheading: { color: COLORS.textMuted, fontSize: 12, marginTop: 4, marginBottom: 16, lineHeight: 18 },
  googleVerifiedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: RADII.button,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderColor: 'rgba(52, 211, 153, 0.35)',
    borderWidth: 1,
    marginBottom: 14,
  },
  googleBannerText: { color: COLORS.successLight, fontSize: 11, fontWeight: '700', flex: 1 },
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
  termsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: COLORS.gold, borderColor: COLORS.gold },
  termsText: { color: COLORS.textMuted, fontSize: 11, flex: 1 },
  googleSignupBtn: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFF',
    paddingVertical: 12,
    borderRadius: RADII.button,
  },
  googleG: { fontSize: 15, fontWeight: '900', color: '#4285F4' },
  googleSignupText: { color: '#111827', fontSize: 13, fontWeight: '700' },
  resendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
  },
  resendText: { color: COLORS.gold, fontSize: 12, fontWeight: '700' },
});
