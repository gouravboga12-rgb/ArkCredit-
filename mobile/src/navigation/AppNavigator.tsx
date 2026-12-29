import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { CreditCard, Home, Receipt, User } from 'lucide-react-native';
import { useMobileStore } from '../core/store';
import { COLORS } from '../theme/colors';
import {
  AppStackParamList,
  AuthStackParamList,
  MainTabParamList,
} from './types';
import { SplashScreen } from '../screens/SplashScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { SignUpScreen } from '../screens/SignUpScreen';
import { ForgotPasswordScreen } from '../screens/ForgotPasswordScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { PaymentHistoryScreen } from '../screens/PaymentHistoryScreen';
import { CardsScreen } from '../screens/CardsScreen';
import { ConsumerDetailsScreen } from '../screens/ConsumerDetailsScreen';
import { PayDuesScreen } from '../screens/PayDuesScreen';
import { NotificationsScreen } from '../screens/NotificationsScreen';
import { ReceiptScreen } from '../screens/ReceiptScreen';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const AppStack = createNativeStackNavigator<AppStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

const MainTabs: React.FC = () => {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: {
          backgroundColor: '#121215',
          borderTopColor: COLORS.border,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarActiveTintColor: COLORS.gold,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: '700',
        },
        tabBarIcon: ({ color, size }) => {
          if (route.name === 'Home') return <Home size={size - 2} color={color} />;
          if (route.name === 'Payments') return <Receipt size={size - 2} color={color} />;
          if (route.name === 'Cards') return <CreditCard size={size - 2} color={color} />;
          return <User size={size - 2} color={color} />;
        },
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Payments" component={PaymentHistoryScreen} />
      <Tab.Screen name="Cards" component={CardsScreen} />
      <Tab.Screen name="Profile" component={ConsumerDetailsScreen} />
    </Tab.Navigator>
  );
};

export const AppNavigator: React.FC<{ navigationRef?: any }> = ({ navigationRef }) => {
  const hasHydrated = useMobileStore((s) => s.hasHydrated);
  const consumerSession = useMobileStore((s) => s.consumerSession);

  if (!hasHydrated) {
    return <SplashScreen />;
  }

  return (
    <NavigationContainer ref={navigationRef}>
      {consumerSession?.token ? (
        <AppStack.Navigator screenOptions={{ headerShown: false }}>
          <AppStack.Screen name="MainTabs" component={MainTabs} />
          <AppStack.Screen name="PayDues" component={PayDuesScreen} />
          <AppStack.Screen name="Notifications" component={NotificationsScreen} />
          <AppStack.Screen name="Receipt" component={ReceiptScreen} />
        </AppStack.Navigator>
      ) : (
        <AuthStack.Navigator screenOptions={{ headerShown: false }}>
          <AuthStack.Screen name="Login" component={LoginScreen} />
          <AuthStack.Screen name="SignUp" component={SignUpScreen} />
          <AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
        </AuthStack.Navigator>
      )}
    </NavigationContainer>
  );
};
