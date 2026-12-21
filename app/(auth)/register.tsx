import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, StyleSheet, ScrollView, ActivityIndicator, Image } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { theme } from '../../src/theme/tokens';
import { ASTRA_APP } from '../../src/theme/astraAppTokens';
import { authApi } from '../../src/services/api';
import { MaterialIcons } from '@expo/vector-icons';
import { useToast } from '../../src/context/ToastContext';
import { axiosClient } from '../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../src/core/api/endpoints';
import { OTPVerificationModal } from '../../src/components/auth/OTPVerificationModal';
import { GoogleAuthButton } from '../../src/components/auth/GoogleAuthButton';

const GENDER_OPTIONS = ['Male', 'Female', 'Other'];
const Q1_OPTIONS = ['Childhood nickname', "Mother's maiden name", "First pet's name", 'City of birth'];
const Q2_OPTIONS = ['Favorite book', 'First car', 'Favorite food', 'Favorite movie'];

// Gender-specific Avatar Preset Collections
const MALE_AVATARS = [
  'https://api.dicebear.com/7.x/avataaars/png?seed=Felix&gender=male',
  'https://api.dicebear.com/7.x/avataaars/png?seed=Jack&gender=male',
  'https://api.dicebear.com/7.x/avataaars/png?seed=Alexander&gender=male',
  'https://api.dicebear.com/7.x/micah/png?seed=MaleHero',
  'https://api.dicebear.com/7.x/personas/png?seed=MaleVibe',
  'https://api.dicebear.com/7.x/bottts/png?seed=CyberMale',
  'https://api.dicebear.com/7.x/adventurer/png?seed=WarriorMale',
];

const FEMALE_AVATARS = [
  'https://api.dicebear.com/7.x/avataaars/png?seed=Sophia&gender=female',
  'https://api.dicebear.com/7.x/avataaars/png?seed=Emma&gender=female',
  'https://api.dicebear.com/7.x/avataaars/png?seed=Mia&gender=female',
  'https://api.dicebear.com/7.x/micah/png?seed=FemaleHero',
  'https://api.dicebear.com/7.x/personas/png?seed=FemaleVibe',
  'https://api.dicebear.com/7.x/bottts/png?seed=CyberFemale',
  'https://api.dicebear.com/7.x/adventurer/png?seed=WarriorFemale',
];

const OTHER_AVATARS = [
  'https://api.dicebear.com/7.x/bottts/png?seed=NeonBot',
  'https://api.dicebear.com/7.x/identicon/png?seed=Matrix',
  'https://api.dicebear.com/7.x/shapes/png?seed=Aura',
  'https://api.dicebear.com/7.x/miniavs/png?seed=Vibes',
  'https://api.dicebear.com/7.x/avataaars/png?seed=Cosmic',
];

export function validateRegistrationForm(
  form: { name: string; handle: string; email: string; password: string; confirmPassword: string },
  agreeTerms: boolean
): { valid: boolean; error?: string } {
  if (!form.name || form.name.trim().length < 2) {
    return { valid: false, error: 'Please enter your full name (at least 2 characters).' };
  }
  if (!form.handle || form.handle.trim().length < 3) {
    return { valid: false, error: 'Please choose a handle (at least 3 characters).' };
  }
  const email = (form.email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  if (!form.password || form.password.length < 6) {
    return { valid: false, error: 'Password must be at least 6 characters.' };
  }
  if (form.password !== form.confirmPassword) {
    return { valid: false, error: 'Passwords do not match.' };
  }
  if (!agreeTerms) {
    return { valid: false, error: 'You must agree to the Terms of Service.' };
  }
  return { valid: true };
}

export default function RegisterScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const { showError, showSuccess } = useToast();

  const [form, setForm] = useState({
    name: '',
    handle: '',
    email: params.email || '',
    password: '',
    confirmPassword: '',
    dob: '',
    gender: '',
    avatar: MALE_AVATARS[0],
    securityQuestion1: '',
    securityAnswer1: '',
    securityQuestion2: '',
    securityAnswer2: '',
  });

  const [loading, setLoading] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);

  const handleSendEmailOtp = async () => {
    const email = form.email.trim();
    if (!email || !email.includes('@')) {
      showError('Please enter a valid email address first.');
      return;
    }
    setSendingOtp(true);
    try {
      const res = await axiosClient.post(ENDPOINTS.AUTH.SEND_OTP, {
        target: email,
        type: 'email'
      });
      setShowOtpModal(true);
      showSuccess(res.data?.message || 'Verification code sent to your email!');
    } catch (err: any) {
      showError(err.response?.data?.message || 'Failed to send OTP code.');
    } finally {
      setSendingOtp(false);
    }
  };

  // Dropdown states
  const [showGender, setShowGender] = useState(false);
  const [showQ1, setShowQ1] = useState(false);
  const [showQ2, setShowQ2] = useState(false);

  // Avatar Tray states
  const [showAvatarTray, setShowAvatarTray] = useState(false);
  const [avatarCategory, setAvatarCategory] = useState<'Male' | 'Female' | 'Other'>('Male');

  const updateForm = (key: string, value: string) => setForm(prev => ({ ...prev, [key]: value }));

  const handleGenderSelect = (selectedGender: string) => {
    updateForm('gender', selectedGender);
    setShowGender(false);

    // Automatically switch avatar presets and open tray according to gender selected!
    if (selectedGender === 'Male') {
      setAvatarCategory('Male');
      updateForm('avatar', MALE_AVATARS[0]);
    } else if (selectedGender === 'Female') {
      setAvatarCategory('Female');
      updateForm('avatar', FEMALE_AVATARS[0]);
    } else {
      setAvatarCategory('Other');
      updateForm('avatar', OTHER_AVATARS[0]);
    }
    setShowAvatarTray(true); // Auto-open Avatar Tray!
  };

  const handleRegister = async () => {
    const check = validateRegistrationForm(form, agreeTerms);
    if (!check.valid) {
      showError(check.error || 'Please check all required fields.');
      return;
    }

    try {
      setLoading(true);
      const res = await authApi.register({
        name: form.name.trim(),
        handle: form.handle.trim(),
        email: form.email.trim(),
        password: form.password,
        dateOfBirth: form.dob,
        gender: form.gender,
        avatar: form.avatar,
        securityQuestions: [
          { question: form.securityQuestion1, answer: form.securityAnswer1 },
          { question: form.securityQuestion2, answer: form.securityAnswer2 },
        ]
      } as any);
      
      const { user, token, refreshToken } = res.data?.data || res.data || res;
      
      // Store tokens securely
      const { setSecureItem } = await import('../../src/core/storage/secureStore');
      if (token) await setSecureItem('accessToken', token);
      if (refreshToken) await setSecureItem('refreshToken', refreshToken);
      
      // Set credentials in Redux
      const { activateAccountSession } = await import('../../src/core/auth/sessionLifecycle');
      const store = (await import('../../src/store')).store;
      await activateAccountSession(user, token, store.dispatch);
      
      // Connect socket & register event bus
      const { socketClient } = await import('../../src/core/socket/socketClient');
      const { registerSocketEventBus } = await import('../../src/core/socket/socketEventBus');
      socketClient.connect(token);
      registerSocketEventBus(store);
      
      showSuccess('Account created successfully!');
      router.replace('/(tabs)' as any);
    } catch (err: any) {
      showError(err?.response?.data?.message || err.message || "Registration Failed");
    } finally {
      setLoading(false);
    }
  };

  const renderDropdown = (
    label: string,
    value: string,
    options: string[],
    show: boolean,
    setShow: (s: boolean) => void,
    onChange: (v: string) => void
  ) => (
    <View style={[styles.fieldContainer, { zIndex: show ? 1000 : 1 }]}>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity style={styles.dropdownBtn} onPress={() => setShow(!show)}>
        <Text style={[styles.dropdownBtnText, !value && { color: '#64748b' }]}>{value || 'Select option'}</Text>
        <MaterialIcons name={show ? 'keyboard-arrow-up' : 'keyboard-arrow-down'} size={20} color="#64748b" />
      </TouchableOpacity>
      {show && (
        <View style={styles.dropdownList}>
          {options.map((opt, i) => (
            <TouchableOpacity key={i} style={styles.dropdownItem} onPress={() => { onChange(opt); setShow(false); }}>
              <Text style={styles.dropdownItemText}>{opt}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.titleText}>Create Account</Text>
          <Text style={styles.subtitleText}>Join the enterprise real-time network</Text>
        </View>

        <View style={styles.glassCard}>
          {/* Avatar Preview & Selection Header */}
          <View style={styles.avatarPreviewContainer}>
            <TouchableOpacity onPress={() => setShowAvatarTray(!showAvatarTray)} style={styles.avatarWrapper}>
              <Image source={{ uri: form.avatar }} style={styles.avatarImage} />
              <View style={styles.editAvatarBadge}>
                <MaterialIcons name="edit" size={14} color="#ffffff" />
              </View>
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 14 }}>Profile Avatar</Text>
              <Text style={{ color: '#94a3b8', fontSize: 11 }}>
                {form.gender ? `${form.gender} collection active` : 'Select gender below to expand tray'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setShowAvatarTray(!showAvatarTray)}
              style={styles.trayToggleBtn}
            >
              <Text style={styles.trayToggleText}>{showAvatarTray ? 'Hide Tray' : '🎨 Choose Avatar'}</Text>
            </TouchableOpacity>
          </View>

          {/* Dynamic Gender-based Avatar Tray */}
          {showAvatarTray && (
            <View style={styles.avatarTrayCard}>
              <View style={styles.trayHeader}>
                <Text style={styles.trayTitle}>Select Avatar ({avatarCategory} Collection)</Text>
                {/* Category Switcher Tabs */}
                <View style={styles.categoryTabRow}>
                  <TouchableOpacity
                    onPress={() => { setAvatarCategory('Male'); updateForm('avatar', MALE_AVATARS[0]); }}
                    style={[styles.categoryTab, avatarCategory === 'Male' && styles.categoryTabActive]}
                  >
                    <Text style={[styles.categoryTabText, avatarCategory === 'Male' && styles.categoryTabTextActive]}>👨 Male</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => { setAvatarCategory('Female'); updateForm('avatar', FEMALE_AVATARS[0]); }}
                    style={[styles.categoryTab, avatarCategory === 'Female' && styles.categoryTabActive]}
                  >
                    <Text style={[styles.categoryTabText, avatarCategory === 'Female' && styles.categoryTabTextActive]}>👩 Female</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => { setAvatarCategory('Other'); updateForm('avatar', OTHER_AVATARS[0]); }}
                    style={[styles.categoryTab, avatarCategory === 'Other' && styles.categoryTabActive]}
                  >
                    <Text style={[styles.categoryTabText, avatarCategory === 'Other' && styles.categoryTabTextActive]}>🤖 Other</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Avatar Grid */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.avatarGridScroll}>
                {(avatarCategory === 'Male' ? MALE_AVATARS : avatarCategory === 'Female' ? FEMALE_AVATARS : OTHER_AVATARS).map((uri, index) => {
                  const isSelected = form.avatar === uri;
                  return (
                    <TouchableOpacity
                      key={index}
                      onPress={() => updateForm('avatar', uri)}
                      style={[styles.avatarOptionCard, isSelected && styles.avatarOptionSelected]}
                    >
                      <Image source={{ uri }} style={styles.avatarOptionImg} />
                      {isSelected && (
                        <View style={styles.selectedCheckBadge}>
                          <MaterialIcons name="check" size={12} color="#ffffff" />
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Basic Info */}
          <View style={styles.fieldContainer}>
            <Text style={styles.label}>FULL NAME</Text>
            <TextInput value={form.name} onChangeText={v => updateForm('name', v)} placeholder="John Doe" placeholderTextColor="#64748b" style={styles.glassInput} />
          </View>
          
          <View style={styles.fieldContainer}>
            <Text style={styles.label}>USERNAME (HANDLE)</Text>
            <TextInput value={form.handle} onChangeText={v => updateForm('handle', v)} placeholder="username" autoCapitalize="none" placeholderTextColor="#64748b" style={styles.glassInput} />
          </View>

          <View style={styles.fieldContainer}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.label}>EMAIL ADDRESS</Text>
              {isEmailVerified ? (
                <Text style={{ color: '#10b981', fontSize: 12, fontWeight: 'bold' }}>✓ Verified</Text>
              ) : (
                <TouchableOpacity onPress={handleSendEmailOtp} disabled={sendingOtp}>
                  <Text style={{ color: '#38bdf8', fontSize: 12, fontWeight: '600' }}>
                    {sendingOtp ? 'Sending...' : '✉️ Verify Email with OTP'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
            <TextInput
              value={form.email}
              onChangeText={v => {
                updateForm('email', v);
                setIsEmailVerified(false);
              }}
              placeholder="name@domain.com"
              keyboardType="email-address"
              autoCapitalize="none"
              placeholderTextColor="#64748b"
              style={styles.glassInput}
            />
          </View>

          <View style={styles.fieldContainer}>
            <Text style={styles.label}>DATE OF BIRTH</Text>
            <TextInput value={form.dob} onChangeText={v => updateForm('dob', v)} placeholder="YYYY-MM-DD" placeholderTextColor="#64748b" style={styles.glassInput} />
          </View>

          {/* Gender Selector */}
          {renderDropdown('GENDER', form.gender, GENDER_OPTIONS, showGender, setShowGender, handleGenderSelect)}

          {/* Passwords */}
          <View style={styles.fieldContainer}>
            <Text style={styles.label}>PASSWORD</Text>
            <TextInput value={form.password} onChangeText={v => updateForm('password', v)} placeholder="Create strong password" secureTextEntry placeholderTextColor="#64748b" style={styles.glassInput} />
          </View>

          <View style={styles.fieldContainer}>
            <Text style={styles.label}>CONFIRM PASSWORD</Text>
            <TextInput value={form.confirmPassword} onChangeText={v => updateForm('confirmPassword', v)} placeholder="Re-enter password" secureTextEntry placeholderTextColor="#64748b" style={styles.glassInput} />
          </View>

          {/* Security Questions */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Security Questions</Text>
          </View>

          {renderDropdown('SECURITY QUESTION 1', form.securityQuestion1, Q1_OPTIONS, showQ1, setShowQ1, v => updateForm('securityQuestion1', v))}
          <View style={styles.fieldContainer}>
            <Text style={styles.label}>ANSWER 1</Text>
            <TextInput value={form.securityAnswer1} onChangeText={v => updateForm('securityAnswer1', v)} placeholder="Your answer" placeholderTextColor="#64748b" style={styles.glassInput} />
          </View>

          {renderDropdown('SECURITY QUESTION 2', form.securityQuestion2, Q2_OPTIONS, showQ2, setShowQ2, v => updateForm('securityQuestion2', v))}
          <View style={styles.fieldContainer}>
            <Text style={styles.label}>ANSWER 2</Text>
            <TextInput value={form.securityAnswer2} onChangeText={v => updateForm('securityAnswer2', v)} placeholder="Your answer" placeholderTextColor="#64748b" style={styles.glassInput} />
          </View>

          {/* Terms Checkbox */}
          <TouchableOpacity onPress={() => setAgreeTerms(!agreeTerms)} style={styles.checkboxRow}>
            <View style={[styles.checkbox, agreeTerms && styles.checkboxActive]}>
              {agreeTerms && <Text style={styles.checkmark}>✓</Text>}
            </View>
            <Text style={styles.termsLabel}>I agree to the Terms of Service & Privacy Policy</Text>
          </TouchableOpacity>

          {/* Submit CTA */}
          <TouchableOpacity onPress={handleRegister} style={styles.primaryButton} disabled={loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Register</Text>}
          </TouchableOpacity>

          {/* Divider */}
          <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 6 }}>
            <View style={{ flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.1)' }} />
            <Text style={{ color: '#64748b', fontSize: 11, marginHorizontal: 12, fontWeight: '600' }}>OR</Text>
            <View style={{ flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.1)' }} />
          </View>

          {/* Google Sign Up CTA */}
          <GoogleAuthButton mode="signup" />
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Already have an account? </Text>
          <TouchableOpacity onPress={() => router.push('/(auth)/login' as any)}>
            <Text style={styles.signInLink}>Login</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* OTP Verification Modal */}
      <OTPVerificationModal
        visible={showOtpModal}
        onClose={() => setShowOtpModal(false)}
        target={form.email.trim()}
        type="email"
        mode="verify"
        onSuccess={() => {
          setIsEmailVerified(true);
          showSuccess('Email verified successfully!');
        }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: ASTRA_APP.canvas },
  scrollContent: { paddingHorizontal: 24, paddingVertical: 40, gap: 16 },
  header: { gap: 4, marginBottom: 10 },
  titleText: { fontSize: 24, fontWeight: 'bold', color: ASTRA_APP.textPrimary },
  subtitleText: { fontSize: 13, color: ASTRA_APP.textMuted },
  glassCard: {
    backgroundColor: ASTRA_APP.surfaceSolid, borderRadius: ASTRA_APP.radiusModal,
    borderWidth: 1, borderColor: ASTRA_APP.border,
    padding: 20, gap: 16,
  },
  avatarPreviewContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ASTRA_APP.surfaceRaised,
    borderColor: ASTRA_APP.border,
    borderWidth: 1,
    borderRadius: ASTRA_APP.radiusCard,
    padding: 12,
    gap: 12
  },
  avatarWrapper: {
    position: 'relative',
  },
  avatarImage: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#1e293b',
    borderWidth: 2,
    borderColor: '#3b82f6'
  },
  editAvatarBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    backgroundColor: '#3b82f6',
    borderRadius: 10,
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#0f172a'
  },
  trayToggleBtn: {
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    borderColor: 'rgba(59, 130, 246, 0.3)',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  trayToggleText: {
    color: '#60a5fa',
    fontWeight: 'bold',
    fontSize: 12
  },
  avatarTrayCard: {
    backgroundColor: 'rgba(30, 41, 59, 0.9)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.3)',
    padding: 14,
    gap: 12
  },
  trayHeader: {
    gap: 8
  },
  trayTitle: {
    color: '#38bdf8',
    fontSize: 12,
    fontWeight: 'bold'
  },
  categoryTabRow: {
    flexDirection: 'row',
    gap: 6
  },
  categoryTab: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.05)'
  },
  categoryTabActive: {
    backgroundColor: '#3b82f6'
  },
  categoryTabText: {
    color: '#94a3b8',
    fontSize: 11,
    fontWeight: '600'
  },
  categoryTabTextActive: {
    color: '#ffffff',
    fontWeight: 'bold'
  },
  avatarGridScroll: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 4
  },
  avatarOptionCard: {
    position: 'relative',
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#0f172a',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  avatarOptionSelected: {
    borderColor: '#3b82f6',
    borderWidth: 3,
    shadowColor: '#3b82f6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 6
  },
  avatarOptionImg: {
    width: 54,
    height: 54,
    borderRadius: 27
  },
  selectedCheckBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: '#10b981',
    borderRadius: 10,
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#0f172a'
  },
  sectionHeader: { marginTop: 10, borderBottomWidth: 1, borderBottomColor: ASTRA_APP.border, paddingBottom: 6 },
  sectionTitle: { fontSize: 14, fontWeight: 'bold', color: ASTRA_APP.cyanText },
  fieldContainer: { gap: 6, position: 'relative' },
  label: { fontSize: 10.5, fontWeight: 'bold', color: ASTRA_APP.textSecondary, letterSpacing: 0.8 },
  glassInput: {
    backgroundColor: ASTRA_APP.surfaceRaised, borderWidth: 1, borderColor: ASTRA_APP.border,
    borderRadius: ASTRA_APP.radiusCard, paddingHorizontal: 16, paddingVertical: 12, color: ASTRA_APP.textPrimary, fontSize: 14,
  },
  dropdownBtn: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: ASTRA_APP.surfaceRaised, borderWidth: 1, borderColor: ASTRA_APP.border,
    borderRadius: ASTRA_APP.radiusCard, paddingHorizontal: 16, paddingVertical: 12,
  },
  dropdownBtnText: { color: ASTRA_APP.textPrimary, fontSize: 14 },
  dropdownList: {
    position: 'absolute', top: 65, left: 0, right: 0, zIndex: 9999,
    backgroundColor: ASTRA_APP.surfaceInteractive, borderRadius: ASTRA_APP.radiusCard, borderWidth: 1, borderColor: ASTRA_APP.borderStrong,
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 5,
  },
  dropdownItem: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: ASTRA_APP.borderSubtle },
  dropdownItemText: { color: ASTRA_APP.textPrimary, fontSize: 14 },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  checkbox: { width: 18, height: 18, borderRadius: 5, borderWidth: 1, borderColor: ASTRA_APP.borderStrong, backgroundColor: ASTRA_APP.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  checkboxActive: { backgroundColor: ASTRA_APP.brand, borderColor: ASTRA_APP.brand },
  checkmark: { color: ASTRA_APP.textOnBrand, fontSize: 11, fontWeight: 'bold' },
  termsLabel: { fontSize: 11.5, color: ASTRA_APP.textSecondary },
  primaryButton: {
    backgroundColor: ASTRA_APP.brand, borderRadius: ASTRA_APP.radiusCard, paddingVertical: 14,
    alignItems: 'center', justifyContent: 'center', marginTop: 10,
    shadowColor: ASTRA_APP.brand, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 12, elevation: 6,
  },
  primaryButtonText: { color: ASTRA_APP.textOnBrand, fontSize: 14, fontWeight: 'bold' },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 10 },
  footerText: { color: ASTRA_APP.textMuted, fontSize: 12 },
  signInLink: { color: ASTRA_APP.brandText, fontSize: 12, fontWeight: 'bold' },
});
