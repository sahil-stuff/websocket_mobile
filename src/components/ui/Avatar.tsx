import React from 'react';
import { View, Image, StyleSheet, ViewProps } from 'react-native';
import { theme } from '../../theme/tokens';

export interface AvatarProps extends ViewProps {
  source?: any;
  size?: number;
}

export const Avatar: React.FC<AvatarProps> = ({ source, size = 48, style, ...props }) => {
  return (
    <View style={[styles.container, { width: size, height: size, borderRadius: size / 2 }, style]} {...props}>
      {source ? (
        <Image source={source} style={[styles.image, { borderRadius: size / 2 }]} />
      ) : (
        <View style={[styles.placeholder, { borderRadius: size / 2 }]} />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: theme.colors.bg.surfaceRaised,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  placeholder: {
    width: '100%',
    height: '100%',
    backgroundColor: theme.colors.bg.glassBorder,
  },
});
