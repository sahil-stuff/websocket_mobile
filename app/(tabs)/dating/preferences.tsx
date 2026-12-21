import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Switch, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { datingApi } from '../../../src/services/datingApi';
import { useToast } from '../../../src/context/ToastContext';
import { ASTRA_APP } from '../../../src/theme/astraAppTokens';

const DEFAULT_FILTERS = {
  ageMin: 18,
  ageMax: 50,
  distance: 50,
  genders: ['Male', 'Female', 'Non-binary'],
  lookingFor: 'Relationship',
  minCompatibility: 60,
  incognitoMode: false,
};

export default function DatingPreferencesScreen() {
  const router = useRouter();
  const { showSuccess, showError, showInfo } = useToast();

  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await datingApi.getProfile();
        const prof = res?.data || res?.profile || res;
        if (prof && typeof prof === 'object') {
          const prefs = prof.preferences || {};
          setFilters((prev) => ({
            ...prev,
            ageMin: typeof prefs.ageRange?.min === 'number' ? prefs.ageRange.min : prev.ageMin,
            ageMax: typeof prefs.ageRange?.max === 'number' ? prefs.ageRange.max : prev.ageMax,
            distance: typeof prefs.maxDistance === 'number' ? prefs.maxDistance : prev.distance,
            lookingFor: prefs.lookingFor || prev.lookingFor,
            genders: Array.isArray(prefs.genders) && prefs.genders.length > 0 ? prefs.genders : prev.genders,
            minCompatibility: typeof prefs.minCompatibility === 'number' ? prefs.minCompatibility : prev.minCompatibility,
            incognitoMode: Boolean(prof.incognitoMode ?? prof.privacy?.incognitoMode),
          }));
        }
      } catch {
        // Fallback to defaults if profile doesn't exist yet
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const adjust = (key: 'ageMin' | 'ageMax' | 'distance' | 'minCompatibility', delta: number) => {
    setFilters((prev) => {
      if (key === 'ageMin') {
        const next = Math.max(18, Math.min(prev.ageMax - 1, prev.ageMin + delta));
        return { ...prev, ageMin: next };
      }
      if (key === 'ageMax') {
        const next = Math.max(prev.ageMin + 1, Math.min(99, prev.ageMax + delta));
        return { ...prev, ageMax: next };
      }
      if (key === 'distance') {
        const next = Math.max(1, Math.min(100, prev.distance + delta));
        return { ...prev, distance: next };
      }
      const next = Math.max(0, Math.min(99, prev.minCompatibility + delta));
      return { ...prev, minCompatibility: next };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await datingApi.updateProfile({
        preferences: {
          ageRange: { min: filters.ageMin, max: filters.ageMax },
          maxDistance: filters.distance,
          genders: filters.genders,
          lookingFor: filters.lookingFor,
          minCompatibility: filters.minCompatibility,
        },
      });
      await datingApi.updatePrivacy({ incognitoMode: filters.incognitoMode });
      showSuccess('Your dating preferences have been saved');
      router.back();
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Could not save preferences');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setFilters(DEFAULT_FILTERS);
    showInfo('Preferences reset to defaults — tap Save to persist');
  };

  if (loading) {
    return (
      <View style={[styles.container, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color={ASTRA_APP.rose} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <MaterialIcons name="arrow-back" size={24} color={ASTRA_APP.brandText} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Dating Preferences</Text>
        <TouchableOpacity onPress={handleSave} disabled={saving} style={styles.saveBtn}>
          <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save'}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Who You're Looking For</Text>

        <View style={styles.field}>
          <Text style={styles.label}>LOOKING FOR</Text>
          <View style={styles.radioGroup}>
            {['Relationship', 'Casual', 'Friendship', 'Not Sure'].map((option) => (
              <TouchableOpacity
                key={option}
                onPress={() => setFilters((prev) => ({ ...prev, lookingFor: option }))}
                style={[styles.radioBtn, filters.lookingFor === option && styles.radioBtnActive]}
              >
                <Text style={[styles.radioText, filters.lookingFor === option && styles.radioTextActive]}>{option}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>GENDERS</Text>
          <View style={styles.radioGroup}>
            {['Male', 'Female', 'Non-binary', 'Everyone'].map((option) => {
              const isAll = option === 'Everyone' && filters.genders.length === 3;
              const active = option === 'Everyone' ? isAll : filters.genders.includes(option);
              return (
                <TouchableOpacity
                  key={option}
                  onPress={() => {
                    if (option === 'Everyone') {
                      setFilters((prev) => ({ ...prev, genders: ['Male', 'Female', 'Non-binary'] }));
                    } else if (filters.genders.includes(option)) {
                      const next = filters.genders.filter((g) => g !== option);
                      setFilters((prev) => ({ ...prev, genders: next.length > 0 ? next : [option] }));
                    } else {
                      setFilters((prev) => ({ ...prev, genders: [...prev.genders, option] }));
                    }
                  }}
                  style={[styles.radioBtn, active && styles.radioBtnActive]}
                >
                  <Text style={[styles.radioText, active && styles.radioTextActive]}>{option}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Filters</Text>

        <View style={styles.field}>
          <Text style={styles.label}>AGE RANGE</Text>
          <View style={styles.stepperRow}>
            <TouchableOpacity style={styles.stepBtn} onPress={() => adjust('ageMin', -1)}>
              <Text style={styles.stepBtnText}>Min -</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.stepBtn} onPress={() => adjust('ageMin', 1)}>
              <Text style={styles.stepBtnText}>Min +</Text>
            </TouchableOpacity>
            <Text style={styles.rangeLabel}>{filters.ageMin} - {filters.ageMax}</Text>
            <TouchableOpacity style={styles.stepBtn} onPress={() => adjust('ageMax', -1)}>
              <Text style={styles.stepBtnText}>Max -</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.stepBtn} onPress={() => adjust('ageMax', 1)}>
              <Text style={styles.stepBtnText}>Max +</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>MAX DISTANCE</Text>
          <View style={styles.stepperRow}>
            <TouchableOpacity style={styles.stepBtn} onPress={() => adjust('distance', -5)}>
              <Text style={styles.stepBtnText}>-5 km</Text>
            </TouchableOpacity>
            <Text style={styles.rangeLabel}>{filters.distance} km</Text>
            <TouchableOpacity style={styles.stepBtn} onPress={() => adjust('distance', 5)}>
              <Text style={styles.stepBtnText}>+5 km</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>MIN COMPATIBILITY</Text>
          <View style={styles.stepperRow}>
            <TouchableOpacity style={styles.stepBtn} onPress={() => adjust('minCompatibility', -5)}>
              <Text style={styles.stepBtnText}>-5%</Text>
            </TouchableOpacity>
            <Text style={styles.rangeLabel}>{filters.minCompatibility}%</Text>
            <TouchableOpacity style={styles.stepBtn} onPress={() => adjust('minCompatibility', 5)}>
              <Text style={styles.stepBtnText}>+5%</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Privacy &amp; Reset</Text>

        <View style={styles.advancedRow}>
          <MaterialIcons name="visibility-off" size={22} color={ASTRA_APP.brandText} />
          <Text style={styles.advancedText}>Incognito Mode</Text>
          <Switch
            value={filters.incognitoMode}
            onValueChange={(v) => setFilters((prev) => ({ ...prev, incognitoMode: v }))}
            trackColor={{ false: ASTRA_APP.surfaceInteractive, true: ASTRA_APP.rose }}
            thumbColor={ASTRA_APP.textPrimary}
          />
        </View>

        <TouchableOpacity style={styles.advancedRow} onPress={handleReset}>
          <MaterialIcons name="restore" size={22} color={ASTRA_APP.danger} />
          <Text style={[styles.advancedText, { color: ASTRA_APP.danger }]}>Reset preferences to defaults</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: ASTRA_APP.canvas },
  content: { padding: 20, paddingBottom: 40, gap: 20 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 14,
    paddingBottom: 10,
    backgroundColor: ASTRA_APP.surface,
    borderBottomWidth: 1,
    borderBottomColor: ASTRA_APP.border,
    marginHorizontal: -20,
    paddingHorizontal: 20,
  },
  headerTitle: { fontSize: 18, fontWeight: 'bold', color: ASTRA_APP.textPrimary },
  saveBtn: { backgroundColor: ASTRA_APP.brand, paddingHorizontal: 16, paddingVertical: 8, borderRadius: ASTRA_APP.radiusSm + 4 },
  saveBtnText: { color: ASTRA_APP.textOnBrand, fontSize: 14, fontWeight: 'bold' },
  section: {
    backgroundColor: ASTRA_APP.surfaceSolid,
    borderWidth: 1,
    borderColor: ASTRA_APP.border,
    borderRadius: ASTRA_APP.radiusModal,
    padding: 20,
    gap: 16,
  },
  sectionTitle: { fontSize: 16, fontWeight: 'bold', color: ASTRA_APP.textPrimary, marginBottom: 4 },
  field: { gap: 8 },
  label: { fontSize: 11, fontWeight: 'bold', color: ASTRA_APP.textMuted, letterSpacing: 0.8 },
  radioGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  radioBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: ASTRA_APP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_APP.border,
    borderRadius: ASTRA_APP.radiusPill,
  },
  radioBtnActive: { backgroundColor: ASTRA_APP.violetBg, borderColor: ASTRA_APP.violet },
  radioText: { fontSize: 13, color: ASTRA_APP.textSecondary, fontWeight: '500' },
  radioTextActive: { color: ASTRA_APP.violetText, fontWeight: 'bold' },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: ASTRA_APP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_APP.border,
    borderRadius: ASTRA_APP.radiusCard,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  stepBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: ASTRA_APP.radiusSm,
    backgroundColor: ASTRA_APP.surfaceInteractive,
    borderWidth: 1,
    borderColor: ASTRA_APP.borderSubtle,
  },
  stepBtnText: { color: ASTRA_APP.textPrimary, fontSize: 12, fontWeight: '700' },
  rangeLabel: { fontSize: 16, fontWeight: 'bold', color: ASTRA_APP.brandText },
  advancedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: ASTRA_APP.borderSubtle,
  },
  advancedText: { fontSize: 15, color: ASTRA_APP.textSecondary, flex: 1 },
});
