import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import { AlertCircle, Lock, Mail, UserPlus } from 'lucide-react-native';
import { mobileApi } from '../core/api';
import { GOOGLE_CLIENT_ID } from '../core/config';
import { syncConsumerSocketRooms } from '../core/socket';
import { useMobileStore } from '../core/store';
import { GoogleProfileInfo } from '../core/shared';
import { AkrLogo } from '../components/AkrLogo';
import { GoldButton, OutlineGoldButton } from '../components/Buttons';
import { InputField } from '../components/InputField';
import { registerForExpoPushNotificationsAsync } from '../services/notifications';
import { AuthStackParamList } from '../navigation/types';
import { COLORS, RADII } from '../theme/colors';

WebBrowser.maybeCompleteAuthSession();

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export const LoginScreen: React.FC<Props> = ({ navigation }) => {
  const setConsumerSession = useMobileStore((s) => s.setConsumerSession);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingGoogle, setPendingGoogle] = useState<{
    googleProfile: GoogleProfileInfo;
    googleToken: { accessToken: string };
  } | null>(null);

  const [request, response, promptAsync] = Google.useAuthRequest({
    clientId: GOOGLE_CLIENT_ID,
    androidClientId: GOOGLE_CLIENT_ID,
    iosClientId: GOOGLE_CLIENT_ID,
  });

  useEffect(() => {
    if (response?.type === 'success' && response.authentication?.accessToken) {
      handleGoogleAccessToken(response.authentication.accessToken);
    } else if (response?.type === 'error' || response?.type === 'dismiss') {
      setGoogleLoading(false);
    }
  }, [response]);

  const finishLogin = async (session: any) => {
    setConsumerSession(session);
    syncConsumerSocketRooms();
    registerForExpoPushNotificationsAsync().catch(() => {});
  };

  const handleSignIn = async () => {
    if (!identifier.trim() || !password) {
      setError('Please enter your Account ID / Mobile / Email and password.');
      return;
    }
    try {
      setLoading(true);
      setError(null);
      setPendingGoogle(null);
      const session = await mobileApi.login(identifier.trim(), password);
      await finishLogin(session);
    } catch (err: any) {
      setError(err?.message || 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAccessToken = async (accessToken: string) => {
    try {
      setGoogleLoading(true);
      setError(null);
      setPendingGoogle(null);
      const session = await mobileApi.loginWithGoogle({ accessToken });
      await finishLogin(session);
    } catch (err: any) {
      if (err?.data?.code === 'ACCOUNT_NOT_FOUND' || err?.status === 404) {
        const verifiedProfile = err?.data?.googleProfile;
        const googleToken = { accessToken };
        if (verifiedProfile) {
          navigation.navigate('SignUp', {
            googleProfile: verifiedProfile,
            googleToken,
            fromGoogleLogin: true,
          });
          return;
        }
        setPendingGoogle(verifiedProfile ? { googleProfile: verifiedProfile, googleToken } : null);
        setError(
          err?.data?.error ||
            'No account found with this Google email. Please complete Sign Up first.'
        );
      } else {
        setError(err?.message || 'Google sign-in failed');
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.logoWrap}>
            <AkrLogo size="lg" />
          </View>

          <View style={styles.headerBlock}>
            <Text style={styles.heading}>Welcome Back</Text>
            <Text style={styles.subheading}>
              Sign in to your AKR Credit Capital account and stay in control.
            </Text>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <View style={styles.errorRow}>
                <AlertCircle size={16} color={COLORS.dangerLight} style={{ marginTop: 2 }} />
                <Text style={styles.errorMsg}>{error}</Text>
              </View>
              {pendingGoogle ? (
                <TouchableOpacity
                  style={styles.goSignupBtn}
                  onPress={() =>
                    navigation.navigate('SignUp', {
                      ...pendingGoogle,
                      fromGoogleLogin: true,
                    })
                  }
                >
                  <UserPlus size={14} color="#000" />
                  <Text style={styles.goSignupText}>Go to Sign Up</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          <InputField
            label="Account ID, Mobile Number or Email"
            placeholder="e.g. 9876543210, user@gmail.com, or AKR ID"
            autoCapitalize="none"
            keyboardType="email-address"
            value={identifier}
            onChangeText={setIdentifier}
            leftIcon={<Mail size={17} color={COLORS.textMuted} />}
          />

          <InputField
            label="Password"
            placeholder="••••••••"
            isPassword
            value={password}
            onChangeText={setPassword}
            leftIcon={<Lock size={17} color={COLORS.textMuted} />}
          />

          <GoldButton
            title="Sign In"
            onPress={handleSignIn}
            loading={loading}
            disabled={googleLoading}
            style={{ marginTop: 4 }}
          />

          <TouchableOpacity
            onPress={() => navigation.navigate('ForgotPassword')}
            style={styles.forgotLink}
          >
            <Text style={styles.forgotText}>Forgot Password?</Text>
          </TouchableOpacity>

          <View style={styles.orRow}>
            <View style={styles.orLine} />
            <Text style={styles.orLabel}>OR</Text>
            <View style={styles.orLine} />
          </View>

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={!request || googleLoading || loading}
            onPress={() => {
              setGoogleLoading(true);
              promptAsync();
            }}
            style={styles.googleBtn}
          >
            {googleLoading ? (
              <ActivityIndicator size="small" color="#111" />
            ) : (
              <Text style={styles.googleG}>G</Text>
            )}
            <Text style={styles.googleText}>
              {googleLoading ? 'Connecting Google...' : 'Continue with Google'}
            </Text>
          </TouchableOpacity>

          <OutlineGoldButton
            title="Create Account"
            onPress={() => navigation.navigate('SignUp')}
            style={{ marginTop: 12 }}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingTop: 16,
    paddingBottom: 32,
  },
  logoWrap: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  headerBlock: {
    marginBottom: 20,
  },
  heading: {
    color: COLORS.textPrimary,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  subheading: {
    color: COLORS.textMuted,
    fontSize: 13,
    marginTop: 6,
    lineHeight: 19,
  },
  errorBox: {
    backgroundColor: 'rgba(127, 29, 29, 0.45)',
    borderColor: 'rgba(220, 38, 38, 0.5)',
    borderWidth: 1,
    borderRadius: RADII.button,
    padding: 12,
    marginBottom: 16,
    gap: 8,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  errorMsg: {
    flex: 1,
    color: '#FCA5A5',
    fontSize: 12,
    lineHeight: 17,
  },
  goSignupBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: COLORS.gold,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  goSignupText: {
    color: '#000',
    fontWeight: '700',
    fontSize: 12,
  },
  forgotLink: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  forgotText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.border,
  },
  orLabel: {
    color: COLORS.textDim,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    paddingVertical: 13,
    borderRadius: RADII.button,
  },
  googleG: {
    fontSize: 16,
    fontWeight: '900',
    color: '#4285F4',
  },
  googleText: {
    color: '#111827',
    fontSize: 14,
    fontWeight: '700',
  },
});
