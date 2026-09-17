import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

export interface LocationTagProps {
  locationName: string;
  variant?: number; // 0 (Medium Pill), 1 (Small Slim), 2 (XL Banner), 3 (Vertical Stacked Box), 4 (Outline Frame)
  onPress?: () => void;
  style?: any;
}

export default function LocationTag({
  locationName,
  variant = 0,
  onPress,
  style,
}: LocationTagProps) {
  const v = Math.abs(variant) % 5;

  const renderContent = () => {
    switch (v) {
      case 0:
        // Variant 0: Standard Medium Pill (Horizontal Row)
        return (
          <View style={[styles.containerMedium, styles.variant0, style]}>
            <MaterialIcons name="location-on" size={22} color="#0d59f2" />
            <Text style={styles.textMedium0} numberOfLines={2}>
              {locationName}
            </Text>
          </View>
        );
      case 1:
        // Variant 1: Compact Slim Capsule (Small & Minimal)
        return (
          <View style={[styles.containerSmall, styles.variant1, style]}>
            <MaterialIcons name="location-on" size={14} color="#ef4444" />
            <Text style={styles.textSmall1} numberOfLines={1}>
              {locationName}
            </Text>
          </View>
        );
      case 2:
        // Variant 2: XL Hero Banner (Large & Prominent)
        return (
          <View style={[styles.containerLarge, styles.variant2, style]}>
            <MaterialIcons name="location-on" size={28} color="#ffffff" />
            <Text style={styles.textLarge2} numberOfLines={2}>
              {locationName}
            </Text>
          </View>
        );
      case 3:
        // Variant 3: Vertical Stacked Box (Centered Card with Top Icon)
        return (
          <View style={[styles.containerStacked, styles.variant3, style]}>
            <View style={styles.iconCircle3}>
              <MaterialIcons name="location-on" size={26} color="#38ef7d" />
            </View>
            <Text style={styles.textStacked3} numberOfLines={2}>
              {locationName}
            </Text>
          </View>
        );
      case 4:
        // Variant 4: Outline Frame Tag (Border Only with Warm Coral Accent)
        return (
          <View style={[styles.containerOutline, styles.variant4, style]}>
            <MaterialIcons name="location-on" size={18} color="#ff7e5f" />
            <Text style={styles.textOutline4} numberOfLines={2}>
              {locationName}
            </Text>
          </View>
        );
      default:
        return null;
    }
  };

  if (onPress) {
    return (
      <TouchableOpacity activeOpacity={0.85} onPress={onPress}>
        {renderContent()}
      </TouchableOpacity>
    );
  }

  return renderContent();
}

const styles = StyleSheet.create({
  // --- Variant 0: Standard Medium Pill ---
  containerMedium: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 24,
    maxWidth: 300,
    gap: 8,
  },
  variant0: {
    backgroundColor: '#ffffff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 5,
  },
  textMedium0: {
    color: '#0d59f2',
    fontWeight: 'bold',
    fontSize: 16,
    flexShrink: 1,
  },

  // --- Variant 1: Compact Slim Capsule ---
  containerSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    maxWidth: 240,
    gap: 4,
  },
  variant1: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  textSmall1: {
    color: '#ffffff',
    fontWeight: '600',
    fontSize: 12,
    flexShrink: 1,
  },

  // --- Variant 2: XL Hero Banner ---
  containerLarge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 32,
    maxWidth: 360,
    gap: 10,
  },
  variant2: {
    backgroundColor: '#0d59f2',
    shadowColor: '#0d59f2',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 8,
  },
  textLarge2: {
    color: '#ffffff',
    fontWeight: '800',
    fontSize: 20,
    flexShrink: 1,
    letterSpacing: 0.3,
  },

  // --- Variant 3: Vertical Stacked Card ---
  containerStacked: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 20,
    minWidth: 150,
    maxWidth: 260,
    gap: 6,
  },
  variant3: {
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    borderWidth: 1.5,
    borderColor: '#38ef7d',
    shadowColor: '#38ef7d',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  iconCircle3: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(56, 239, 125, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textStacked3: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 14,
    textAlign: 'center',
  },

  // --- Variant 4: Outline Frame Tag ---
  containerOutline: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    maxWidth: 280,
    borderWidth: 2,
    gap: 6,
  },
  variant4: {
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    borderColor: '#ff7e5f',
  },
  textOutline4: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 14,
    flexShrink: 1,
  },
});
