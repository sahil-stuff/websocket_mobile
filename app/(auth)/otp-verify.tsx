import React, { useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, StyleSheet, ActivityIndicator } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useDispatch } from 'react-redux';
import { activateAccountSession } from '../../src/core/auth/sessionLifecycle';
import { setSecureItem } from '../../src/core/storage/secureStore';
import { theme } from '../../src/theme/tokens';
import { axiosClient } from '../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../src/core/api/endpoints';
import { useToast } from '../../src/context/ToastContext';

export default function OTPVerifyScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string; target?: string; mode?: string }>();
  const dispatch = useDispatch();
  const { showError, showSuccess } = useToast();

  const targetEmail = String(params.email || params.target || '').trim();
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const inputRefs = useRef<Array<TextInput | null>>([]);

  const handleDigitChange = (index: number, text: string) => {
    const clean = text.replace(/[^0-9]/g, '').slice(-1);
    const next = [...otp];
    next[index] = clean;
    setOtp(next);
    if (clean && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleResend = async () => {
    if (!targetEmail) {
      showError('Missing email address. Go back and enter your email.');
      return;
    }
    setResending(true);
    try {
      await axiosClient.post(ENDPOINTS.AUTH.SEND_OTP, { target: targetEmail, type: 'email' });
      showSuccess('A new 6-digit code has been sent.');
    } catch (error: any) {
      showError(error?.response?.data?.message || 'Could not resend verification code.');
    } finally {
      setResending(false);
    }
  };

  const handleVerify = async () => {
    const code = otp.join('');
    if (code.length !== 6) {
      showError('Please enter the complete 6-digit verification code.');
      return;
    }
    if (!targetEmail) {
      showError('Missing email target. Please go back and restart verification.');
      return;
    }
    setSubmitting(true);
    try {
      const endpoint = params.mode === 'login' ? '/auth/otp/login' : ENDPOINTS.AUTH.VERIFY_OTP;
      const response = await axiosClient.post(endpoint, {
        target: targetEmail,
        email: targetEmail,
        code,
        otp: code,
        type: 'email',
      });
      const data = response.data;
      const token = data.token || data.data?.token || data.accessToken || data.data?.accessToken;
      const user = data.user || data.data?.user;

      if (token && user) {
        await setSecureItem('accessToken', token);
        await activateAccountSession(user, token, dispatch);
        showSuccess('Verified and signed in!');
        router.replace('/(tabs)' as any);
      } else {
        showSuccess('Verification code confirmed!');
        router.back();
      }
    } catch (error: any) {
      showError(error?.response?.data?.message || error?.message || 'Invalid or expired verification code');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.innerContainer}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()}>
            <Text style={styles.backLink}>← Back</Text>
          </TouchableOpacity>
          <Text style={styles.titleText}>Verification Code</Text>
          <Text style={styles.subtitleText}>
            {targetEmail ? `Enter the 6-digit code sent to ${targetEmail}` : 'Enter the 6-digit verification code'}
          </Text>
        </View>

        <View style={styles.glassCard}>
          <View style={styles.otpRow}>
            {otp.map((digit, index) => (
              <TextInput
                key={index}
                ref={(el) => {
                  inputRefs.current[index] = el;
                }}
                value={digit}
                maxLength={1}
                keyboardType="number-pad"
                style={styles.otpBox}
                onChangeText={(text) => handleDigitChange(index, text)}
              />
            ))}
          </View>

          <View style={styles.resendRow}>
            <Text style={styles.resendText}>Didn't receive code? </Text>
            <TouchableOpacity onPress={handleResend} disabled={resending}>
              <Text style={styles.resendLink}>{resending ? 'Sending...' : 'Resend Code'}</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity onPress={handleVerify} disabled={submitting} style={styles.primaryButton}>
            {submitting ? (
              <ActivityIndicator color="#ffffff" size="small" />
            ) : (
              <Text style={styles.primaryButtonText}>Verify &amp; Continue</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg.base },
  innerContainer: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, gap: 20 },
  header: { gap: 6 },
  backLink: { fontSize: 12, color: '#60a5fa', fontWeight: 'bold', marginBottom: 4 },
  titleText: { fontSize: 24, fontWeight: 'bold', color: '#ffffff', fontFamily: theme.typography.fontFamily.display },
  subtitleText: { fontSize: 12, color: '#94a3b8' },
  glassCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    padding: 24,
    gap: 20,
  },
  otpRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  otpBox: {
    flex: 1,
    height: 52,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    color: '#ffffff',
    fontSize: 20,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  resendRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  resendText: { color: '#94a3b8', fontSize: 12 },
  resendLink: { color: '#60a5fa', fontSize: 12, fontWeight: 'bold' },
  primaryButton: {
    backgroundColor: theme.colors.accent.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: { color: '#ffffff', fontSize: 14, fontWeight: 'bold' },
});
