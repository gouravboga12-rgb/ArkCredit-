import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AkrLogo } from '../components/AkrLogo';
import { COLORS } from '../theme/colors';

export const SplashScreen: React.FC = () => {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.glow} />
      <AkrLogo size="lg" />
      <Text style={styles.tagline}>Premium EMI &amp; Store Financing</Text>
      <ActivityIndicator size="small" color={COLORS.gold} style={styles.loader} />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  glow: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(212, 175, 55, 0.08)',
  },
  tagline: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 14,
    letterSpacing: 0.6,
  },
  loader: {
    marginTop: 28,
  },
});
