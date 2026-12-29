import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../theme/colors';

interface AkrLogoProps {
  size?: 'sm' | 'md' | 'lg';
}

export const AkrLogo: React.FC<AkrLogoProps> = ({ size = 'md' }) => {
  const imgSize = size === 'sm' ? 36 : size === 'lg' ? 84 : 52;
  return (
    <View style={styles.container}>
      <Image
        source={require('../../assets/akr_logo.png')}
        style={[
          styles.image,
          { width: imgSize * 1.4, height: imgSize, borderRadius: size === 'sm' ? 8 : 12 },
        ]}
        resizeMode="contain"
      />
      {size !== 'sm' && (
        <Text style={[styles.subtitle, size === 'lg' && { fontSize: 12, marginTop: 6 }]}>
          CREDIT CAPITAL
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    borderWidth: 1,
    borderColor: COLORS.borderGold,
    backgroundColor: '#000',
  },
  subtitle: {
    color: COLORS.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 3,
    marginTop: 4,
  },
});
