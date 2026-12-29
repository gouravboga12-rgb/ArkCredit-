import { GoogleProfileInfo, Payment } from '../core/shared';

export type AuthStackParamList = {
  Login: undefined;
  SignUp:
    | {
        googleProfile?: GoogleProfileInfo;
        googleToken?: { accessToken?: string; credential?: string };
        fromGoogleLogin?: boolean;
      }
    | undefined;
  ForgotPassword: undefined;
};

export type MainTabParamList = {
  Home: undefined;
  Payments: undefined;
  Cards: undefined;
  Profile: undefined;
};

export type AppStackParamList = {
  MainTabs: { screen?: keyof MainTabParamList } | undefined;
  PayDues: { planId?: string } | undefined;
  Notifications: undefined;
  Receipt: { paymentId?: string; payment?: Payment };
};
