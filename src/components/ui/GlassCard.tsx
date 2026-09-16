import React from 'react';
import { View, TouchableOpacity, StyleSheet, ViewProps, ViewStyle } from 'react-native';
import { useTheme } from '../../hooks/useTheme';

export interface GlassCardProps extends ViewProps {
  children: React.ReactNode;
  variant?: 'default' | 'raised' | 'outlined' | 'interactive';
  onPress?: () => void;
  style?: ViewStyle | ViewStyle[];
}

export const GlassCard: React.FC<GlassCardProps> = ({
  children,
  variant = 'default',
  onPress,
  style,
  ...props
}) => {
  const { isDark, colors } = useTheme();

  const getVariantStyles = (): ViewStyle => {
    switch (variant) {
      case 'raised':
        return {
          backgroundColor: isDark ? 'rgba(30, 41, 59, 0.85)' : '#ffffff',
          borderColor: colors.cardBorder,
          borderWidth: 1,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: isDark ? 0.4 : 0.08,
          shadowRadius: 12,
          elevation: 4,
        };
      case 'outlined':
        return {
          backgroundColor: 'transparent',
          borderColor: colors.cardBorder,
          borderWidth: 1,
        };
      case 'interactive':
      case 'default':
      default:
        return {
          backgroundColor: colors.cardBg,
          borderColor: colors.cardBorder,
          borderWidth: 1,
        };
    }
  };

  const containerStyle = [styles.baseContainer, getVariantStyles(), style];

  if (onPress || variant === 'interactive') {
    return (
      <TouchableOpacity
        style={containerStyle}
        onPress={onPress}
        activeOpacity={0.75}
        {...(props as any)}
      >
        {children}
      </TouchableOpacity>
    );
  }

  return (
    <View style={containerStyle} {...props}>
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  baseContainer: {
    borderRadius: 20,
    padding: 16,
    overflow: 'hidden',
  },
});

export default GlassCard;
