import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useSelector } from 'react-redux';
import { theme } from '../../src/theme/tokens';
import { datingApi } from '../../src/services/datingApi';
import { useToast } from '../../src/context/ToastContext';

export function validateDatingCreatePayload(input: {
  displayName: string;
  age: string | number;
  gender: string;
  bio?: string;
  interests?: string;
}): {
  valid: boolean;
  error?: string;
  payload?: { displayName: string; age: number; gender: 'male' | 'female' | 'other'; bio: string; interests: string[] };
} {
  const displayName = input.displayName.trim();
  if (displayName.length < 2) {
    return { valid: false, error: 'Display name must be at least 2 characters' };
  }
  const parsedAge = Number(input.age);
  if (!Number.isFinite(parsedAge) || !Number.isInteger(parsedAge) || parsedAge < 18 || parsedAge > 100) {
    return { valid: false, error: 'Enter a valid age between 18 and 100' };
  }
  const g = input.gender.trim().toLowerCase();
  const gender: 'male' | 'female' | 'other' = g === 'male' || g === 'female' ? g : 'other';
  const interests = (input.interests || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    valid: true,
    payload: {
      displayName,
      age: parsedAge,
      gender,
      bio: (input.bio || '').trim(),
      interests,
    },
  };
}

export default function DatingProfileCreateScreen() {
  const router = useRouter();
  const { showSuccess, showInfo, showError } = useToast();
  const mainUser = useSelector((state: any) => state.auth?.user);

  const [displayName, setDisplayName] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | 'other'>('other');
  const [bio, setBio] = useState('');
  const [interests, setInterests] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleImportMainProfile = () => {
    if (!mainUser) {
      showError('Main profile not loaded yet');
      return;
    }
    const name = mainUser.displayName || mainUser.name || mainUser.username || '';
    if (name) setDisplayName(name);
    if (typeof mainUser.bio === 'string' && mainUser.bio.trim()) setBio(mainUser.bio.trim());
    showInfo('Imported display name and bio from your main profile');
  };

  const handleSubmit = async () => {
    const check = validateDatingCreatePayload({ displayName, age, gender, bio, interests });
    if (!check.valid || !check.payload) {
      showError(check.error || 'Please fill in all required fields');
      return;
    }
    setSubmitting(true);
    try {
      try {
        await datingApi.createProfile(check.payload);
      } catch {
        await datingApi.updateProfile(check.payload);
      }
      showSuccess('Dating profile saved');
      router.replace('/(tabs)/location/dating' as any);
    } catch (e: any) {
      showError(e?.response?.data?.message || e?.message || 'Failed to create profile');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backLink}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Create Dating Profile</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.wizardHeader}>
          <Text style={styles.subtitle}>Set up your opt-in dating profile to discover nearby matches</Text>
        </View>

        <View style={styles.glassCard}>
          <Text style={styles.cardTitle}>Basic Information</Text>
          <Text style={styles.cardSubtitle}>Separate from your main social profile</Text>

          <TouchableOpacity style={styles.importBtn} onPress={handleImportMainProfile}>
            <Text style={styles.importBtnText}>Import from Main Profile</Text>
          </TouchableOpacity>

          <View style={styles.field}>
            <Text style={styles.label}>DISPLAY NAME *</Text>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="Your dating display name"
              placeholderTextColor="#64748b"
              style={styles.glassInput}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>AGE (18-100) *</Text>
            <TextInput
              value={age}
              onChangeText={setAge}
              keyboardType="number-pad"
              placeholder="e.g. 25"
              placeholderTextColor="#64748b"
              style={styles.glassInput}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>GENDER *</Text>
            <View style={styles.genderRow}>
              {(['male', 'female', 'other'] as const).map((g) => (
                <TouchableOpacity
                  key={g}
                  onPress={() => setGender(g)}
                  style={[styles.genderPill, gender === g && styles.genderPillActive]}
                >
                  <Text style={[styles.genderText, gender === g && styles.genderTextActive]}>
                    {g.charAt(0).toUpperCase() + g.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>BIO</Text>
            <TextInput
              value={bio}
              onChangeText={setBio}
              multiline
              numberOfLines={3}
              placeholder="Write a short bio..."
              placeholderTextColor="#64748b"
              style={[styles.glassInput, styles.textArea]}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>INTERESTS (comma separated)</Text>
            <TextInput
              value={interests}
              onChangeText={setInterests}
              placeholder="Music, Coffee, Travel"
              placeholderTextColor="#64748b"
              style={styles.glassInput}
            />
          </View>

          <TouchableOpacity onPress={handleSubmit} disabled={submitting} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>
              {submitting ? 'Saving Profile...' : 'Save Profile & Start Discovering'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg.base },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 54,
    paddingHorizontal: 20,
    paddingBottom: 16,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  backLink: { color: '#60a5fa', fontSize: 12, fontWeight: 'bold' },
  headerTitle: { fontSize: 16, fontWeight: 'bold', color: '#ffffff', fontFamily: theme.typography.fontFamily.display },
  scrollContent: { padding: 20, gap: 16 },
  wizardHeader: { alignItems: 'center' },
  subtitle: { fontSize: 12, color: '#94a3b8', textAlign: 'center' },
  glassCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 24,
    padding: 20,
    gap: 14,
  },
  cardTitle: { fontSize: 16, fontWeight: 'bold', color: '#ffffff', fontFamily: theme.typography.fontFamily.display },
  cardSubtitle: { fontSize: 11, color: '#94a3b8' },
  importBtn: {
    backgroundColor: 'rgba(13, 89, 242, 0.2)',
    borderColor: 'rgba(13, 89, 242, 0.4)',
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: 'center',
  },
  importBtnText: { color: '#60a5fa', fontSize: 12, fontWeight: 'bold' },
  field: { gap: 6 },
  label: { fontSize: 10, fontWeight: 'bold', color: '#cbd5e1', letterSpacing: 0.8 },
  glassInput: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#f8fafc',
    fontSize: 14,
  },
  textArea: { height: 72, textAlignVertical: 'top' },
  genderRow: { flexDirection: 'row', gap: 8 },
  genderPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  genderPillActive: { backgroundColor: 'rgba(244, 63, 94, 0.2)', borderColor: '#f43f5e' },
  genderText: { color: '#cbd5e1', fontSize: 13, fontWeight: '600' },
  genderTextActive: { color: '#f43f5e', fontWeight: 'bold' },
  primaryBtn: {
    backgroundColor: theme.colors.accent.dating,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: { color: '#ffffff', fontSize: 14, fontWeight: 'bold' },
});
