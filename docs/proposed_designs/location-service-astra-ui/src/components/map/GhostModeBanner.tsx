import React, { useState, useEffect } from 'react';
import { View, Text, Switch, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MaterialIcons } from '@expo/vector-icons';
import { locationApi } from '../../services/locationApi';
import { ASTRA_MAP } from '../../theme/astraMapTokens';

export const PRIVACY_STORAGE_KEY = '@location_privacy_settings';

interface GhostModeBannerProps {
  compact?: boolean;
  onGhostModeChange?: (enabled: boolean) => void;
}

export function GhostModeBanner({ compact = false, onGhostModeChange }: GhostModeBannerProps) {
  const [ghostMode, setGhostMode] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(PRIVACY_STORAGE_KEY)
      .then((raw) => {
        if (!mounted || !raw) return;
        const parsed = JSON.parse(raw);
        if (typeof parsed.ghostMode === 'boolean') {
          setGhostMode(parsed.ghostMode);
          onGhostModeChange?.(parsed.ghostMode);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const toggleGhostMode = async (value: boolean) => {
    const prev = ghostMode;
    setGhostMode(value);
    setPending(true);
    try {
      await locationApi.updatePrivacy({ ghostMode: value, fuzzyLocation: value, fuzzyRadius: 1000 });
      const raw = await AsyncStorage.getItem(PRIVACY_STORAGE_KEY);
      const existing = raw ? JSON.parse(raw) : {};
      await AsyncStorage.setItem(PRIVACY_STORAGE_KEY, JSON.stringify({ ...existing, ghostMode: value }));
      onGhostModeChange?.(value);
    } catch (e) {
      setGhostMode(prev);
      console.error('[GhostModeBanner] Privacy update failed:', e);
    } finally {
      setPending(false);
    }
  };

  if (compact) {
    return (
      <View style={[s.compactRow, ghostMode && s.compactRowActive]}>
        <MaterialIcons
          name={ghostMode ? 'visibility-off' : 'shield'}
          size={15}
          color={ghostMode ? ASTRA_MAP.datingText : ASTRA_MAP.activeText}
        />
        <Text style={s.compactLabel}>{ghostMode ? 'Ghost On' : 'Visible'}</Text>
        <Switch
          value={ghostMode}
          disabled={pending}
          onValueChange={toggleGhostMode}
          trackColor={{ false: '#334155', true: ASTRA_MAP.dating }}
          thumbColor="#ffffff"
          style={{ transform: [{ scaleX: 0.8 }, { scaleY: 0.8 }] }}
        />
      </View>
    );
  }

  return (
    <View style={[s.banner, ghostMode && s.bannerActive]}>
      <View style={s.left}>
        <MaterialIcons
          name={ghostMode ? 'visibility-off' : 'shield'}
          size={20}
          color={ghostMode ? ASTRA_MAP.datingText : ASTRA_MAP.active}
        />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>Ghost Mode {ghostMode ? 'Active' : 'Off'}</Text>
          <Text style={s.sub}>
            {ghostMode ? 'Hidden from map, counts & heatmaps' : 'Sharing live visibility per privacy rules'}
          </Text>
        </View>
      </View>
      <Switch
        value={ghostMode}
        disabled={pending}
        onValueChange={toggleGhostMode}
        trackColor={{ false: '#334155', true: ASTRA_MAP.dating }}
        thumbColor="#ffffff"
      />
    </View>
  );
}

const s = StyleSheet.create({
  banner: {
    backgroundColor: ASTRA_MAP.surface,
    borderRadius: ASTRA_MAP.radiusCard,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
  },
  bannerActive: {
    borderColor: ASTRA_MAP.dating,
    backgroundColor: 'rgba(124, 58, 237, 0.18)',
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    marginRight: 8,
  },
  title: {
    color: ASTRA_MAP.textPrimary,
    fontWeight: '700',
    fontSize: 13,
  },
  sub: {
    color: ASTRA_MAP.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: ASTRA_MAP.radiusPill,
    backgroundColor: ASTRA_MAP.activeBg,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
  },
  compactRowActive: {
    backgroundColor: ASTRA_MAP.datingBg,
    borderColor: ASTRA_MAP.dating,
  },
  compactLabel: {
    color: ASTRA_MAP.textPrimary,
    fontSize: 11,
    fontWeight: '600',
  },
});
