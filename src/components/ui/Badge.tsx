import React from 'react';
import { View, Text, StyleSheet, ViewStyle, TextStyle } from 'react-native';
import { MaterialIcons, Ionicons, Feather } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';

export type BadgeVariant = 'live' | 'online' | 'success' | 'warning' | 'error' | 'info' | 'purple' | 'rose' | 'secondary';

export interface BadgeProps {
  label: string;
  variant?: BadgeVariant;
  iconName?: string;
  iconType?: 'material' | 'ionicons' | 'feather';
  pulse?: boolean;
  size?: 'sm' | 'md';
  style?: ViewStyle;
}

export const Badge: React.FC<BadgeProps> = ({
  label,
  variant = 'info',
  iconName,
  iconType = 'material',
  pulse = false,
  size = 'md',
  style,
}) => {
  const { isDark, colors } = useTheme();

  const getVariantStyles = (): { bg: string; border: string; text: string; dot: string } => {
    switch (variant) {
      case 'live':
      case 'error':
        return {
          bg: 'rgba(239, 68, 68, 0.15)',
          border: 'rgba(239, 68, 68, 0.35)',
          text: '#fca5a5',
          dot: '#ef4444',
        };
      case 'online':
      case 'success':
        return {
          bg: 'rgba(34, 197, 94, 0.15)',
          border: 'rgba(34, 197, 94, 0.35)',
          text: '#86efac',
          dot: '#22c55e',
        };
      case 'warning':
        return {
          bg: 'rgba(245, 158, 11, 0.15)',
          border: 'rgba(245, 158, 11, 0.35)',
          text: '#fde047',
          dot: '#f59e0b',
        };
      case 'purple':
        return {
          bg: 'rgba(168, 85, 247, 0.15)',
          border: 'rgba(168, 85, 247, 0.35)',
          text: '#d8b4fe',
          dot: '#a855f7',
        };
      case 'rose':
        return {
          bg: 'rgba(244, 63, 94, 0.15)',
          border: 'rgba(244, 63, 94, 0.35)',
          text: '#fecdd3',
          dot: '#f43f5e',
        };
      case 'secondary':
        return {
          bg: colors.iconBg,
          border: colors.cardBorder,
          text: colors.textSecondary,
          dot: colors.textMuted,
        };
      case 'info':
      default:
        return {
          bg: 'rgba(59, 130, 246, 0.15)',
          border: 'rgba(59, 130, 246, 0.35)',
          text: '#93c5fd',
          dot: '#3b82f6',
        };
    }
  };

  const config = getVariantStyles();
  const isSmall = size === 'sm';

  const renderIcon = () => {
    if (!iconName) return null;
    const iconSize = isSmall ? 10 : 12;
    if (iconType === 'ionicons') return <Ionicons name={iconName as any} size={iconSize} color={config.text} />;
    if (iconType === 'feather') return <Feather name={iconName as any} size={iconSize} color={config.text} />;
    return <MaterialIcons name={iconName as any} size={iconSize} color={config.text} />;
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: config.bg,
          borderColor: config.border,
          paddingHorizontal: isSmall ? 8 : 10,
          paddingVertical: isSmall ? 2 : 4,
        },
        style,
      ]}
    >
      {pulse && <View style={[styles.dot, { backgroundColor: config.dot }]} />}
      {renderIcon()}
      <Text
        style={[
          styles.text,
          {
            color: config.text,
            fontSize: isSmall ? 10 : 11,
          },
        ]}
      >
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 12,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  text: {
    fontWeight: '700',
    letterSpacing: 0.5,
  },
});

export default Badge;
