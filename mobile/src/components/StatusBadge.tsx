import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../theme/colors';

interface StatusBadgeProps {
  label: string;
  tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ label, tone = 'neutral' }) => {
  const palette = {
    success: {
      bg: 'rgba(46, 158, 91, 0.16)',
      border: 'rgba(52, 211, 153, 0.35)',
      text: COLORS.successLight,
    },
    warning: {
      bg: 'rgba(224, 165, 38, 0.16)',
      border: 'rgba(251, 191, 36, 0.38)',
      text: COLORS.amberLight,
    },
    danger: {
      bg: 'rgba(214, 69, 69, 0.18)',
      border: 'rgba(248, 113, 113, 0.45)',
      text: COLORS.dangerLight,
    },
    info: {
      bg: 'rgba(56, 189, 248, 0.15)',
      border: 'rgba(56, 189, 248, 0.35)',
      text: COLORS.sky,
    },
    neutral: {
      bg: '#27272A',
      border: '#3F3F46',
      text: '#D4D4D8',
    },
  }[tone];

  return (
    <View style={[styles.badge, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <Text style={[styles.text, { color: palette.text }]}>{label}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
});
