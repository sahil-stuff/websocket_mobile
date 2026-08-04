import React from 'react';
import { TouchableOpacity, Text, ActivityIndicator } from 'react-native';
import { colors, radius } from '../../theme/tokens';

interface PrimaryButtonProps {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'dating' | 'muted';
}

export function PrimaryButton({
  title,
  onPress,
  loading = false,
  disabled = false,
  variant = 'primary',
}: PrimaryButtonProps) {
  const getBgColor = () => {
    if (disabled) return colors.bg.surfaceRaised;
    if (variant === 'dating') return colors.accent.dating;
    if (variant === 'muted') return colors.accent.primaryMuted;
    return colors.accent.primary;
  };

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      style={{
        backgroundColor: getBgColor(),
        paddingVertical: 16,
        borderRadius: radius.md,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {loading ? (
        <ActivityIndicator color={colors.text.primary} />
      ) : (
        <Text style={{ color: colors.text.primary, fontWeight: 'bold', fontSize: 16 }}>{title}</Text>
      )}
    </TouchableOpacity>
  );
}
