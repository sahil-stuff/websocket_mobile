import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { theme } from '../../src/theme/tokens';
import { axiosClient } from '../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../src/core/api/endpoints';

export default function DatingProfileCreateScreen() {
  const router = useRouter();

  const [step, setStep] = useState(1);
  const [displayName, setDisplayName] = useState('Shahid Beka');
  const [age, setAge] = useState('24');
  const [gender, setGender] = useState('Male');
  const [bio, setBio] = useState('Full-stack software engineer loving WebRTC real-time systems and mobile UX design! ☕');

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backLink}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Create Dating Profile</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Step Indicator Pills (Matching Web App Screenshot 5) */}
        <View style={styles.wizardHeader}>
          <View style={styles.heartLogo}>
            <Text style={styles.heartText}>❤️</Text>
          </View>
          <Text style={styles.subtitle}>Set up your dating profile to start discovering matches</Text>

          <View style={styles.stepPillRow}>
            <View style={[styles.stepDot, step >= 1 && styles.stepDotActive]}>
              <Text style={styles.stepDotText}>1</Text>
            </View>
            <View style={styles.stepLine} />
            <View style={[styles.stepDot, step >= 2 && styles.stepDotActive]}>
              <Text style={styles.stepDotText}>2</Text>
            </View>
            <View style={styles.stepLine} />
            <View style={[styles.stepDot, step >= 3 && styles.stepDotActive]}>
              <Text style={styles.stepDotText}>3</Text>
            </View>
            <View style={styles.stepLine} />
            <View style={[styles.stepDot, step >= 4 && styles.stepDotActive]}>
              <Text style={styles.stepDotText}>4</Text>
            </View>
          </View>
        </View>

        {/* Wizard Form Glass Card */}
        <View style={styles.glassCard}>
          <Text style={styles.cardTitle}>Basic Information</Text>
          <Text style={styles.cardSubtitle}>Tell us about yourself</Text>

          {/* Import Main Profile Button */}
          <TouchableOpacity style={styles.importBtn} onPress={() => Alert.alert('Imported', 'Profile data synced')}>
            <Text style={styles.importBtnText}>📥 Import from Main Profile</Text>
          </TouchableOpacity>

          {/* Display Name */}
          <View style={styles.field}>
            <Text style={styles.label}>DISPLAY NAME *</Text>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              style={styles.glassInput}
            />
          </View>

          {/* Age & Gender Row */}
          <View style={styles.row}>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={styles.label}>AGE *</Text>
              <TextInput
                value={age}
                onChangeText={setAge}
                keyboardType="number-pad"
                style={styles.glassInput}
              />
            </View>

            <View style={[styles.field, { flex: 1 }]}>
              <Text style={styles.label}>GENDER *</Text>
              <TextInput
                value={gender}
                onChangeText={setGender}
                style={styles.glassInput}
              />
            </View>
          </View>

          {/* Bio */}
          <View style={styles.field}>
            <Text style={styles.label}>BIO</Text>
            <TextInput
              value={bio}
              onChangeText={setBio}
              multiline
              numberOfLines={3}
              style={[styles.glassInput, styles.textArea]}
            />
          </View>

          {/* Next CTA */}
          <TouchableOpacity
            onPress={async () => {
              try {
                await axiosClient.post(ENDPOINTS.DATING.PROFILE, {
                  displayName,
                  age: parseInt(age),
                  gender,
                  bio
                });
                router.push('/(tabs)/location/dating' as any);
              } catch(e: any) {
                console.warn(e);
                Alert.alert('Error', e.response?.data?.message || e.message || 'Failed to create profile');
              }
            }}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>Save Profile & Start Swiping ❤️</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.bg.base,
  },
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
  backLink: {
    color: '#60a5fa',
    fontSize: 12,
    fontWeight: 'bold',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#ffffff',
    fontFamily: theme.typography.fontFamily.display,
  },
  scrollContent: {
    padding: 20,
    gap: 20,
  },
  wizardHeader: {
    alignItems: 'center',
    gap: 8,
  },
  heartLogo: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: theme.colors.accent.dating,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heartText: {
    fontSize: 24,
  },
  subtitle: {
    fontSize: 12,
    color: '#94a3b8',
    textAlign: 'center',
  },
  stepPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  stepDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotActive: {
    backgroundColor: theme.colors.accent.dating,
  },
  stepDotText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: 'bold',
  },
  stepLine: {
    width: 20,
    height: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  glassCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 28,
    padding: 20,
    gap: 14,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#ffffff',
    fontFamily: theme.typography.fontFamily.display,
  },
  cardSubtitle: {
    fontSize: 11,
    color: '#94a3b8',
  },
  importBtn: {
    backgroundColor: 'rgba(13, 89, 242, 0.2)',
    borderColor: 'rgba(13, 89, 242, 0.4)',
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: 'center',
  },
  importBtnText: {
    color: '#60a5fa',
    fontSize: 12,
    fontWeight: 'bold',
  },
  field: {
    gap: 4,
  },
  label: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#cbd5e1',
    letterSpacing: 0.8,
  },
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
  textArea: {
    height: 72,
    textAlignVertical: 'top',
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  primaryBtn: {
    backgroundColor: theme.colors.accent.dating,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
    shadowColor: theme.colors.accent.dating,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  primaryBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: 'bold',
  },
});
