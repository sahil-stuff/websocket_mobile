import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, StyleSheet, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { theme } from '../../src/theme/tokens';
import { authApi } from '../../src/services/api';
import { MaterialIcons } from '@expo/vector-icons';

const GENDER_OPTIONS = ['Male', 'Female', 'Other'];
const Q1_OPTIONS = ['Childhood nickname', "Mother's maiden name", "First pet's name", 'City of birth'];
const Q2_OPTIONS = ['Favorite book', 'First car', 'Favorite food', 'Favorite movie'];

export default function RegisterScreen() {
  const router = useRouter();

  const [form, setForm] = useState({
    name: '',
    handle: '',
    email: '',
    password: '',
    confirmPassword: '',
    dob: '',
    gender: '',
    securityQuestion1: '',
    securityAnswer1: '',
    securityQuestion2: '',
    securityAnswer2: '',
  });

  const [loading, setLoading] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);

  // Dropdown states
  const [showGender, setShowGender] = useState(false);
  const [showQ1, setShowQ1] = useState(false);
  const [showQ2, setShowQ2] = useState(false);

  const updateForm = (key: string, value: string) => setForm(prev => ({ ...prev, [key]: value }));

  const handleRegister = async () => {
    if (!agreeTerms) {
      Alert.alert("Error", "You must agree to the Terms of Service.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      Alert.alert("Error", "Passwords do not match.");
      return;
    }

    try {
      setLoading(true);
      const res = await authApi.register({
        name: form.name,
        handle: form.handle,
        email: form.email,
        password: form.password,
        dateOfBirth: new Date(form.dob).toISOString(),
        gender: form.gender,
        securityQuestions: [
          { question: form.securityQuestion1, answer: form.securityAnswer1 },
          { question: form.securityQuestion2, answer: form.securityAnswer2 },
        ]
      });
      
      // Backend returns tokens directly - store them and go to main app
      const { user, token, refreshToken } = res.data.data || res.data;
      
      // Store tokens
      const { setSecureItem } = await import('../../src/core/storage/secureStore');
      await setSecureItem('accessToken', token);
      if (refreshToken) {
        await setSecureItem('refreshToken', refreshToken);
      }
      
      // Set credentials in Redux
      const { setCredentials } = await import('../../src/features/auth/authSlice');
      const store = (await import('../../src/store')).store;
      store.dispatch(setCredentials({ user, token }));
      
      // Connect socket
      const { socketClient } = await import('../../src/core/socket/socketClient');
      const { registerSocketEventBus } = await import('../../src/core/socket/socketEventBus');
      const { store: reduxStore } = await import('../../src/store');
      socketClient.connect(token);
      registerSocketEventBus(reduxStore);
      
      // Navigate directly to main tabs (Home)
      router.replace('/(tabs)' as any);
    } catch (err: any) {
      Alert.alert("Registration Failed", err?.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  const renderDropdown = (label: string, value: string, options: string[], show: boolean, setShow: (s: boolean) => void, onChange: (v: string) => void) => (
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
            <Text style={styles.label}>EMAIL ADDRESS</Text>
            <TextInput value={form.email} onChangeText={v => updateForm('email', v)} placeholder="name@domain.com" keyboardType="email-address" autoCapitalize="none" placeholderTextColor="#64748b" style={styles.glassInput} />
          </View>

          <View style={styles.fieldContainer}>
            <Text style={styles.label}>DATE OF BIRTH</Text>
            <TextInput value={form.dob} onChangeText={v => updateForm('dob', v)} placeholder="YYYY-MM-DD" placeholderTextColor="#64748b" style={styles.glassInput} />
          </View>

          {renderDropdown('GENDER', form.gender, GENDER_OPTIONS, showGender, setShowGender, v => updateForm('gender', v))}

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
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Already have an account? </Text>
          <TouchableOpacity onPress={() => router.push('/(auth)/login' as any)}>
            <Text style={styles.signInLink}>Login</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg.base },
  scrollContent: { paddingHorizontal: 24, paddingVertical: 40, gap: 16 },
  header: { gap: 4, marginBottom: 10 },
  titleText: { fontSize: 24, fontWeight: 'bold', color: '#ffffff' },
  subtitleText: { fontSize: 12, color: '#94a3b8' },
  glassCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.75)', borderRadius: 28,
    borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.1)',
    padding: 20, gap: 16,
  },
  sectionHeader: { marginTop: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.1)', paddingBottom: 6 },
  sectionTitle: { fontSize: 14, fontWeight: 'bold', color: '#38bdf8' },
  fieldContainer: { gap: 6, position: 'relative' },
  label: { fontSize: 10, fontWeight: 'bold', color: '#cbd5e1', letterSpacing: 0.8 },
  glassInput: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12, color: '#f8fafc', fontSize: 14,
  },
  dropdownBtn: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.05)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12,
  },
  dropdownBtnText: { color: '#f8fafc', fontSize: 14 },
  dropdownList: {
    position: 'absolute', top: 65, left: 0, right: 0, zIndex: 9999,
    backgroundColor: '#1e293b', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 5,
  },
  dropdownItem: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  dropdownItemText: { color: '#f8fafc', fontSize: 14 },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  checkbox: { width: 18, height: 18, borderRadius: 5, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.2)', backgroundColor: 'rgba(255, 255, 255, 0.05)', alignItems: 'center', justifyContent: 'center' },
  checkboxActive: { backgroundColor: theme.colors.accent.primary, borderColor: theme.colors.accent.primary },
  checkmark: { color: '#ffffff', fontSize: 11, fontWeight: 'bold' },
  termsLabel: { fontSize: 11, color: '#cbd5e1' },
  primaryButton: {
    backgroundColor: theme.colors.accent.primary, borderRadius: 14, paddingVertical: 14,
    alignItems: 'center', justifyContent: 'center', marginTop: 10,
    shadowColor: theme.colors.accent.primary, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 12, elevation: 6,
  },
  primaryButtonText: { color: '#ffffff', fontSize: 14, fontWeight: 'bold' },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 10 },
  footerText: { color: '#94a3b8', fontSize: 12 },
  signInLink: { color: '#60a5fa', fontSize: 12, fontWeight: 'bold' },
});
