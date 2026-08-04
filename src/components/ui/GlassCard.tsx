import React from 'react';
import { View, ViewStyle, StyleProp } from 'react-native';
import { colors, radius } from '../../theme/tokens';

interface GlassCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function GlassCard({ children, style }: GlassCardProps) {
  return (
    <View
      style={[
        {
          backgroundColor: colors.bg.surface,
          borderRadius: radius.lg,
          borderWidth: 1,
          borderColor: colors.bg.glassBorder,
          padding: 16,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
