import React from 'react';
import { View, Text } from 'react-native';
import { colors } from '../../theme/tokens';
import { PresenceDot } from './PresenceDot';

interface AvatarProps {
  name: string;
  size?: number;
  isOnline?: boolean;
}

export function Avatar({ name, size = 48, isOnline = false }: AvatarProps) {
  const initials = name ? name.substring(0, 2).toUpperCase() : 'US';

  return (
    <View style={{ width: size, height: size, position: 'relative' }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.accent.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: colors.text.primary, fontWeight: 'bold', fontSize: size * 0.38 }}>
          {initials}
        </Text>
      </View>
      {isOnline && (
        <View style={{ position: 'absolute', bottom: 0, right: 0 }}>
          <PresenceDot size={12} />
        </View>
      )}
    </View>
  );
}
