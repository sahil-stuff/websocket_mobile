import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { colors } from '../../theme/tokens';

interface GlassHeaderProps {
  title: string;
  onBack?: () => void;
  rightAction?: React.ReactNode;
}

export function GlassHeader({ title, onBack, rightAction }: GlassHeaderProps) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: 48,
        paddingBottom: 14,
        paddingHorizontal: 16,
        backgroundColor: colors.bg.surface,
        borderBottomWidth: 1,
        borderBottomColor: colors.bg.glassBorder,
      }}
    >
      {onBack ? (
        <TouchableOpacity onPress={onBack}>
          <Text style={{ color: colors.accent.primary, fontSize: 16, fontWeight: 'bold' }}>← Back</Text>
        </TouchableOpacity>
      ) : (
        <View style={{ width: 40 }} />
      )}

      <Text style={{ color: colors.text.primary, fontSize: 18, fontWeight: 'bold' }}>{title}</Text>

      {rightAction ? rightAction : <View style={{ width: 40 }} />}
    </View>
  );
}
