import React, { useState, useEffect } from 'react';
import { View, Text, Switch, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MaterialIcons } from '@expo/vector-icons';
import { locationApi } from '../../../src/services/locationApi';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { PRIVACY_STORAGE_KEY } from '../../../src/components/map/GhostModeBanner';
import { useToast } from '../../../src/context/ToastContext';
import { ASTRA_MAP } from '../../../src/theme/astraMapTokens';

const RADII = [500, 1000, 2000, 5000] as const;
const VISIBILITY_OPTIONS = [
  { key: 'everyone', label: 'Everyone', desc: 'Visible on public discovery & events' },
  { key: 'friends', label: 'Friends Only', desc: 'Only accepted friends see your pin' },
  { key: 'nobody', label: 'Nobody', desc: 'Completely private (same as Ghost Mode)' },
] as const;

export default function LocationPrivacyScreen() {
  const { showSuccess, showError } = useToast();
  const [ghostMode, setGhostMode] = useState(false);
  const [fuzzyLocation, setFuzzyLocation] = useState(false);
  const [fuzzyRadius, setFuzzyRadius] = useState(1000);
  const [visibility, setVisibility] = useState<'everyone' | 'friends' | 'nobody'>('friends');
  const [showDistance, setShowDistance] = useState(true);
  const [trackHistory, setTrackHistory] = useState(false);
  const [discoveryEnabled, setDiscoveryEnabled] = useState(false);
  const [discoveryRadius, setDiscoveryRadius] = useState(10000);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(PRIVACY_STORAGE_KEY)
      .then((raw) => {
        if (!raw || !active) return;
        const p = JSON.parse(raw);
        if (typeof p.ghostMode === 'boolean') setGhostMode(p.ghostMode);
        if (typeof p.fuzzyLocation === 'boolean') setFuzzyLocation(p.fuzzyLocation);
        if (typeof p.fuzzyRadius === 'number') setFuzzyRadius(p.fuzzyRadius);
        if (p.visibility === 'everyone' || p.visibility === 'friends' || p.visibility === 'nobody') {
          setVisibility(p.visibility);
        }
        if (typeof p.showDistance === 'boolean') setShowDistance(p.showDistance);
        if (typeof p.trackHistory === 'boolean') setTrackHistory(p.trackHistory);
        if (typeof p.discoveryEnabled === 'boolean') setDiscoveryEnabled(p.discoveryEnabled);
        if (typeof p.discoveryRadius === 'number') setDiscoveryRadius(p.discoveryRadius);
      })
      .catch(() => {});

    axiosClient
      .get('/location/settings')
      .then((res) => {
        const s = res.data?.settings || res.data?.data;
        if (!s || !active) return;
        if (typeof s.ghostMode === 'boolean') setGhostMode(s.ghostMode);
        if (typeof s.fuzzyLocation === 'boolean') setFuzzyLocation(s.fuzzyLocation);
        if (typeof s.fuzzyRadius === 'number') setFuzzyRadius(s.fuzzyRadius);
        if (s.visibility === 'everyone' || s.visibility === 'friends' || s.visibility === 'nobody') {
          setVisibility(s.visibility);
        }
        if (typeof s.showDistance === 'boolean') setShowDistance(s.showDistance);
        if (typeof s.trackHistory === 'boolean') setTrackHistory(s.trackHistory);
        if (typeof s.discoveryEnabled === 'boolean') setDiscoveryEnabled(s.discoveryEnabled);
        if (typeof s.discoveryRadius === 'number') setDiscoveryRadius(s.discoveryRadius);
        AsyncStorage.setItem(PRIVACY_STORAGE_KEY, JSON.stringify(s)).catch(() => {});
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const commit = async (next: {
    ghostMode?: boolean;
    fuzzyLocation?: boolean;
    fuzzyRadius?: number;
    visibility?: 'everyone' | 'friends' | 'nobody';
    showDistance?: boolean;
    trackHistory?: boolean;
    discoveryEnabled?: boolean;
    discoveryRadius?: number;
  }) => {
    const merged = {
      ghostMode: next.ghostMode ?? ghostMode,
      fuzzyLocation: next.fuzzyLocation ?? fuzzyLocation,
      fuzzyRadius: next.fuzzyRadius ?? fuzzyRadius,
      visibility: next.visibility ?? visibility,
      showDistance: next.showDistance ?? showDistance,
      trackHistory: next.trackHistory ?? trackHistory,
      discoveryEnabled: next.discoveryEnabled ?? discoveryEnabled,
      discoveryRadius: next.discoveryRadius ?? discoveryRadius,
    };
    setSaving(true);
    try {
      await locationApi.updatePrivacy(merged as any);
      await AsyncStorage.setItem(PRIVACY_STORAGE_KEY, JSON.stringify(merged));
      setGhostMode(merged.ghostMode);
      setFuzzyLocation(merged.fuzzyLocation);
      setFuzzyRadius(merged.fuzzyRadius);
      setVisibility(merged.visibility);
      setShowDistance(merged.showDistance);
      setTrackHistory(merged.trackHistory);
      setDiscoveryEnabled(merged.discoveryEnabled);
      setDiscoveryRadius(merged.discoveryRadius);
      showSuccess('Location privacy updated');
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Failed to sync privacy with server');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={s.root} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
      <Text style={s.h1}>Location Privacy</Text>
      <Text style={s.sub}>Single authoritative control for Ghost Mode, precision fuzzing &amp; visibility</Text>

      <View style={[s.card, ghostMode && { borderColor: ASTRA_MAP.dating }]}>
        <View style={s.rowBetween}>
          <View style={s.rowLeft}>
            <MaterialIcons name={ghostMode ? 'visibility-off' : 'shield'} size={22} color={ghostMode ? ASTRA_MAP.datingText : ASTRA_MAP.active} />
            <View style={{ flex: 1 }}>
              <Text style={s.cardTitle}>Ghost Mode</Text>
              <Text style={s.cardSub}>Hides you from maps, counts, heatmaps &amp; stops live GPS broadcasts</Text>
            </View>
          </View>
          <Switch
            value={ghostMode}
            disabled={saving}
            onValueChange={(v) => commit({ ghostMode: v })}
            trackColor={{ false: '#334155', true: ASTRA_MAP.dating }}
            thumbColor="#ffffff"
          />
        </View>
      </View>

      <View style={s.card}>
        <View style={s.rowBetween}>
          <View style={s.rowLeft}>
            <MaterialIcons name="blur-circular" size={22} color={ASTRA_MAP.event} />
            <View style={{ flex: 1 }}>
              <Text style={s.cardTitle}>Approximate (Fuzzy) Area</Text>
              <Text style={s.cardSub}>Shows a coarse radius instead of exact coordinates</Text>
            </View>
          </View>
          <Switch
            value={fuzzyLocation}
            disabled={saving}
            onValueChange={(v) => commit({ fuzzyLocation: v })}
            trackColor={{ false: '#334155', true: ASTRA_MAP.event }}
            thumbColor="#ffffff"
          />
        </View>

        {fuzzyLocation && (
          <View style={s.pillRow}>
            {RADII.map((r) => (
              <TouchableOpacity
                key={r}
                disabled={saving}
                onPress={() => commit({ fuzzyRadius: r })}
                style={[s.radiusPill, fuzzyRadius === r && s.radiusPillActive]}
              >
                <Text style={[s.radiusText, fuzzyRadius === r && { color: '#09080f', fontWeight: '700' }]}>
                  {r >= 1000 ? `${r / 1000} km` : `${r} m`}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      <View style={s.card}>
        <View style={s.rowBetween}>
          <View style={s.rowLeft}>
            <MaterialIcons name="straighten" size={22} color={ASTRA_MAP.active} />
            <View style={{ flex: 1 }}>
              <Text style={s.cardTitle}>Show Distance</Text>
              <Text style={s.cardSub}>Allow authorized viewers to see approximate distance</Text>
            </View>
          </View>
          <Switch
            value={showDistance}
            disabled={saving}
            onValueChange={(v) => commit({ showDistance: v })}
            trackColor={{ false: '#334155', true: ASTRA_MAP.active }}
            thumbColor="#ffffff"
          />
        </View>
      </View>

      <View style={s.card}>
        <View style={s.rowBetween}>
          <View style={s.rowLeft}>
            <MaterialIcons name="history" size={22} color={ASTRA_MAP.deal} />
            <View style={{ flex: 1 }}>
              <Text style={s.cardTitle}>Location History</Text>
              <Text style={s.cardSub}>Record your visited places in server history</Text>
            </View>
          </View>
          <Switch
            value={trackHistory}
            disabled={saving}
            onValueChange={(v) => commit({ trackHistory: v })}
            trackColor={{ false: '#334155', true: ASTRA_MAP.deal }}
            thumbColor="#ffffff"
          />
        </View>
      </View>

      <View style={s.card}>
        <View style={s.rowBetween}>
          <View style={s.rowLeft}>
            <MaterialIcons name="explore" size={22} color={ASTRA_MAP.event} />
            <View style={{ flex: 1 }}>
              <Text style={s.cardTitle}>Nearby Discovery</Text>
              <Text style={s.cardSub}>Opt into nearby people &amp; discovery radar ({Math.round(discoveryRadius / 1000)} km)</Text>
            </View>
          </View>
          <Switch
            value={discoveryEnabled}
            disabled={saving}
            onValueChange={(v) => commit({ discoveryEnabled: v })}
            trackColor={{ false: '#334155', true: ASTRA_MAP.event }}
            thumbColor="#ffffff"
          />
        </View>
        {discoveryEnabled && (
          <View style={s.pillRow}>
            {[5000, 10000, 25000, 50000].map((r) => (
              <TouchableOpacity
                key={r}
                disabled={saving}
                onPress={() => commit({ discoveryRadius: r })}
                style={[s.radiusPill, discoveryRadius === r && s.radiusPillActive]}
              >
                <Text style={[s.radiusText, discoveryRadius === r && { color: '#09080f', fontWeight: '700' }]}>
                  {r / 1000} km
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      <View style={s.card}>
        <Text style={s.cardTitle}>Who Can See Your Location</Text>
        <View style={{ gap: 8, marginTop: 10 }}>
          {VISIBILITY_OPTIONS.map((opt) => {
            const active = visibility === opt.key;
            return (
              <TouchableOpacity
                key={opt.key}
                disabled={saving}
                onPress={() => commit({ visibility: opt.key })}
                style={[s.visRow, active && s.visRowActive]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={s.visLabel}>{opt.label}</Text>
                  <Text style={s.visDesc}>{opt.desc}</Text>
                </View>
                <MaterialIcons
                  name={active ? 'radio-button-checked' : 'radio-button-unchecked'}
                  size={20}
                  color={active ? ASTRA_MAP.active : ASTRA_MAP.textMuted}
                />
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: ASTRA_MAP.canvas },
  h1: { color: ASTRA_MAP.textPrimary, fontSize: 20, fontWeight: '700' },
  sub: { color: ASTRA_MAP.textMuted, fontSize: 12.5, marginTop: -8 },
  card: {
    backgroundColor: ASTRA_MAP.surfaceSolid,
    borderRadius: ASTRA_MAP.radiusCard,
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
    padding: 14,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  cardTitle: { color: ASTRA_MAP.textPrimary, fontSize: 15, fontWeight: '700' },
  cardSub: { color: ASTRA_MAP.textMuted, fontSize: 12, marginTop: 2 },
  pillRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  radiusPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
  },
  radiusPillActive: { backgroundColor: ASTRA_MAP.event, borderColor: ASTRA_MAP.event },
  radiusText: { color: ASTRA_MAP.textSecondary, fontSize: 12.5, fontWeight: '600' },
  visRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
  },
  visRowActive: { borderColor: ASTRA_MAP.active, backgroundColor: ASTRA_MAP.activeBg },
  visLabel: { color: ASTRA_MAP.textPrimary, fontSize: 14, fontWeight: '600' },
  visDesc: { color: ASTRA_MAP.textMuted, fontSize: 12, marginTop: 2 },
});
