import Constants from 'expo-constants';

const extra = (Constants.expoConfig?.extra || {}) as Record<string, string | undefined>;

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL ||
  extra.apiBaseUrl ||
  'http://98.130.105.188/api';

export const WS_URL =
  process.env.EXPO_PUBLIC_WS_URL ||
  extra.wsUrl ||
  'http://98.130.105.188';

export const RAZORPAY_KEY_ID =
  process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID ||
  extra.razorpayKeyId ||
  'rzp_test_Tut4fI6v9dhbjs';

export const GOOGLE_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ||
  extra.googleClientId ||
  '232128680969-40svrvaucn77qbq49oif07iqhvb2ru3e.apps.googleusercontent.com';
