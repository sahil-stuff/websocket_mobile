import React from 'react';
import { View, StyleSheet, ViewProps } from 'react-native';
import { theme } from '../../theme/tokens';

export interface PresenceDotProps extends ViewProps {
  isOnline?: boolean;
  size?: number;
}

export const PresenceDot: React.FC<PresenceDotProps> = ({ isOnline = true, size = 12, style, ...props }) => {
  return (
    <View
      style={[
        styles.dot,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: isOnline ? theme.colors.accent.presence : theme.colors.text.tertiary,
        },
        style,
      ]}
      {...props}
    />
  );
};

const styles = StyleSheet.create({
  dot: {
    borderWidth: 2,
    borderColor: theme.colors.bg.surface,
  },
});
