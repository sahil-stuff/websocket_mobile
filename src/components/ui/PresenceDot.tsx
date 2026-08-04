import React from 'react';
import { View } from 'react-native';
import { colors } from '../../theme/tokens';

interface PresenceDotProps {
  size?: number;
}

export function PresenceDot({ size = 10 }: PresenceDotProps) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.accent.presence,
        borderWidth: 2,
        borderColor: colors.bg.base,
      }}
    />
  );
}
