import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, StatusBar, Platform, TouchableOpacity,
  Switch, ScrollView, ActivityIndicator
} from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { locationApi } from '../../../src/services/locationApi';
import { useToast } from '../../../src/context/ToastContext';
import AsyncStorage from '@react-native-async-storage/async-storage';

const FUZZY_RADII = [
  { label: '100 m', value: 100 },
  { label: '500 m', value: 500 },
  { label: '1 km', value: 1000 },
  { label: '2 km', value: 2000 },
];

export default function LocationPrivacyScreen() {
  const router = useRouter();
  const { showSuccess, showError, showInfo } = useToast();
  
  const [ghostMode, setGhostMode] = useState(false);
  const [fuzzyLocation, setFuzzyLocation] = useState(true);
  const [fuzzyRadius, setFuzzyRadius] = useState(500);
  const [visibility, setVisibility] = useState<'public' | 'friends' | 'ghost'>('public');
  const [loading, setLoading] = useState(false);
  const [clearingHistory, setClearingHistory] = useState(false);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const saved = await AsyncStorage.getItem('@location_privacy_settings');
      if (saved) {
        const parsed = JSON.parse(saved);
        setGhostMode(parsed.ghostMode ?? false);
        setFuzzyLocation(parsed.fuzzyLocation ?? true);
        setFuzzyRadius(parsed.fuzzyRadius ?? 500);
        setVisibility(parsed.visibility ?? 'public');
      }
    } catch (e) {
      console.log('Error loading privacy settings', e);
    }
  };

  const handleSavePrivacy = async (updates: { ghostMode?: boolean; fuzzyLocation?: boolean; fuzzyRadius?: number; visibility?: string }) => {
    try {
      setLoading(true);
      const newSettings = {
        ghostMode: updates.ghostMode ?? ghostMode,
        fuzzyLocation: updates.fuzzyLocation ?? fuzzyLocation,
        fuzzyRadius: updates.fuzzyRadius ?? fuzzyRadius,
        visibility: updates.visibility ?? visibility,
      };

      await locationApi.updatePrivacy(newSettings);
      await AsyncStorage.setItem('@location_privacy_settings', JSON.stringify(newSettings));
      
      if (updates.ghostMode !== undefined) setGhostMode(updates.ghostMode);
      if (updates.fuzzyLocation !== undefined) setFuzzyLocation(updates.fuzzyLocation);
      if (updates.fuzzyRadius !== undefined) setFuzzyRadius(updates.fuzzyRadius);
      if (updates.visibility !== undefined) setVisibility(updates.visibility as any);

      showSuccess('Privacy settings updated');
    } catch (e) {
      showError('Failed to update privacy settings');
    } finally {
      setLoading(false);
    }
  };

  const handleClearHistory = async () => {
    try {
      setClearingHistory(true);
      await AsyncStorage.removeItem('@location_history');
      showSuccess('Location history cleared');
    } catch (e) {
      showError('Failed to clear location history');
    } finally {
      setClearingHistory(false);
    }
  };

  return (
    <View style={s.container}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />
      
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.iconBtn}>
          <MaterialIcons name="arrow-back" size={20} color="#cbd5e1" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Location Privacy</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={s.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Ghost Mode Master Card */}
        <View style={[s.ghostCard, ghostMode && s.ghostCardActive]}>
          <View style={s.cardHeaderRow}>
            <View style={s.iconBoxPurple}>
              <MaterialIcons name="shield" size={24} color="#a855f7" />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={s.cardTitle}>Ghost Mode</Text>
              <Text style={s.cardSub}>
                {ghostMode ? 'Active — Location completely hidden from map' : 'Disabled — Location visible based on privacy rules'}
              </Text>
            </View>
            <Switch
              value={ghostMode}
              onValueChange={(val) => handleSavePrivacy({ ghostMode: val })}
              trackColor={{ false: '#334155', true: '#a855f7' }}
            />
          </View>
        </View>

        {/* Visibility Level Selector */}
        <Text style={s.sectionHeader}>Map Radar Visibility</Text>
        <View style={s.optionsCard}>
          {[
            { id: 'public', label: 'Public Radar', desc: 'Visible to all nearby users on map', icon: 'public', color: '#38bdf8' },
            { id: 'friends', label: 'Friends Only', desc: 'Visible only to accepted friends', icon: 'people', color: '#22c55e' },
            { id: 'ghost', label: 'Stealth Mode', desc: 'Hidden from everyone', icon: 'visibility-off', color: '#a855f7' },
          ].map((item) => (
            <TouchableOpacity
              key={item.id}
              style={[s.optionRow, visibility === item.id && s.optionRowActive]}
              onPress={() => handleSavePrivacy({ visibility: item.id })}
            >
              <MaterialIcons name={item.icon as any} size={22} color={item.color} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={s.optionLabel}>{item.label}</Text>
                <Text style={s.optionSub}>{item.desc}</Text>
              </View>
              {visibility === item.id && (
                <MaterialIcons name="check-circle" size={20} color="#38bdf8" />
              )}
            </TouchableOpacity>
          ))}
        </View>

        {/* Fuzzy Location Precision Radius */}
        <Text style={s.sectionHeader}>Location Precision Fuzzing</Text>
        <View style={s.optionsCard}>
          <View style={s.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.optionLabel}>Fuzzy Location</Text>
              <Text style={s.optionSub}>Offset exact coordinates with a random radius</Text>
            </View>
            <Switch
              value={fuzzyLocation}
              onValueChange={(val) => handleSavePrivacy({ fuzzyLocation: val })}
              trackColor={{ false: '#334155', true: '#0284c7' }}
            />
          </View>

          {fuzzyLocation && (
            <View style={s.radiusSection}>
              <Text style={s.radiusTitle}>Fuzzy Offset Radius</Text>
              <View style={s.radiusChipRow}>
                {FUZZY_RADII.map((r) => (
                  <TouchableOpacity
                    key={r.value}
                    style={[s.radiusChip, fuzzyRadius === r.value && s.radiusChipActive]}
                    onPress={() => handleSavePrivacy({ fuzzyRadius: r.value })}
                  >
                    <Text style={[s.radiusChipText, fuzzyRadius === r.value && s.radiusChipTextActive]}>
                      {r.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}
        </View>

        {/* Location History Management */}
        <Text style={s.sectionHeader}>Data & Permissions</Text>
        <View style={s.optionsCard}>
          <TouchableOpacity style={s.actionRow} onPress={handleClearHistory} disabled={clearingHistory}>
            <MaterialIcons name="delete-sweep" size={22} color="#ef4444" />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={[s.optionLabel, { color: '#ef4444' }]}>Clear Location History</Text>
              <Text style={s.optionSub}>Permanently delete local cached GPS logs</Text>
            </View>
            {clearingHistory ? (
              <ActivityIndicator size="small" color="#ef4444" />
            ) : (
              <MaterialIcons name="chevron-right" size={20} color="#64748b" />
            )}
          </TouchableOpacity>

          <View style={s.divider} />

          <View style={s.actionRow}>
            <MaterialIcons name="security" size={22} color="#38bdf8" />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={s.optionLabel}>Background GPS Permission</Text>
              <Text style={s.optionSub}>Active while app is in foreground and navigating</Text>
            </View>
            <View style={s.activeBadge}>
              <Text style={s.activeBadgeText}>GRANULAR</Text>
            </View>
          </View>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#090d16' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 48 : 16,
    paddingBottom: 16,
  },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#ffffff' },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 40 },
  ghostCard: {
    backgroundColor: 'rgba(168, 85, 247, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(168, 85, 247, 0.25)',
    borderRadius: 20,
    padding: 16,
    marginBottom: 24,
  },
  ghostCardActive: {
    backgroundColor: 'rgba(168, 85, 247, 0.18)',
    borderColor: '#a855f7',
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center' },
  iconBoxPurple: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(168, 85, 247, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { color: '#ffffff', fontSize: 16, fontWeight: 'bold' },
  cardSub: { color: '#94a3b8', fontSize: 12, marginTop: 2 },
  sectionHeader: { color: '#64748b', fontSize: 13, fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 10, marginLeft: 4 },
  optionsCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 18,
    padding: 14,
    marginBottom: 24,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  optionRowActive: {
    backgroundColor: 'rgba(56, 189, 248, 0.08)',
  },
  optionLabel: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
  optionSub: { color: '#94a3b8', fontSize: 12, marginTop: 2 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  radiusSection: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: 'rgba(255, 255, 255, 0.08)' },
  radiusTitle: { color: '#cbd5e1', fontSize: 13, fontWeight: '600', marginBottom: 10 },
  radiusChipRow: { flexDirection: 'row', gap: 8 },
  radiusChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
  },
  radiusChipActive: {
    backgroundColor: '#0284c7',
    borderColor: '#38bdf8',
  },
  radiusChipText: { color: '#94a3b8', fontSize: 13, fontWeight: '600' },
  radiusChipTextActive: { color: '#ffffff', fontWeight: 'bold' },
  actionRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 4 },
  divider: { height: 1, backgroundColor: 'rgba(255, 255, 255, 0.08)', marginVertical: 8 },
  activeBadge: {
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
  },
  activeBadgeText: { color: '#38bdf8', fontSize: 10, fontWeight: 'bold' },
});