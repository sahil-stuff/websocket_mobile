import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useDispatch } from 'react-redux';
import { activateAccountSession } from '../../src/core/auth/sessionLifecycle';
import { getSecureItem } from '../../src/core/storage/secureStore';
import { theme } from '../../src/theme/tokens';
import { ASTRA_APP } from '../../src/theme/astraAppTokens';
import { axiosClient } from '../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../src/core/api/endpoints';
import { useToast } from '../../src/context/ToastContext';

export default function BiometricUnlockScreen() {
  const router = useRouter();
  const dispatch = useDispatch();
  const { showError, showInfo } = useToast();
  const [verifying, setVerifying] = useState(false);

  const handleBiometricAuth = async () => {
    if (verifying) return;
    setVerifying(true);
    try {
      // 1. Check if expo-local-authentication is available on this build
      let LocalAuth: any = null;
      try {
        LocalAuth = require('expo-local-authentication');
      } catch {
        LocalAuth = null;
      }

      if (!LocalAuth || typeof LocalAuth.authenticateAsync !== 'function') {
        showInfo('Biometric authentication is unavailable on this build. Please sign in with your password.');
        router.replace('/(auth)/login' as any);
        return;
      }

      const hasHw = await LocalAuth.hasHardwareAsync();
      const enrolled = hasHw ? await LocalAuth.isEnrolledAsync() : false;
      if (!enrolled) {
        showInfo('No biometrics enrolled on this device. Please sign in with your password.');
        router.replace('/(auth)/login' as any);
        return;
      }
      const bioRes = await LocalAuth.authenticateAsync({
        promptMessage: 'Unlock WebSocket Mobile',
        cancelLabel: 'Use Password',
      });
      if (!bioRes.success) {
        showError('Biometric verification cancelled.');
        return;
      }

      // 2. Restore existing authenticated session from SecureStore (never call blank POST /auth/login)
      const savedToken = await getSecureItem('accessToken');
      if (!savedToken) {
        showInfo('No saved session found. Please sign in with your password.');
        router.replace('/(auth)/login' as any);
        return;
      }

      const meRes = await axiosClient.get(ENDPOINTS.AUTH.ME);
      const user = meRes.data?.user || meRes.data?.data?.user || meRes.data?.data || meRes.data;
      if (!user || (!user._id && !user.id)) {
        router.replace('/(auth)/login' as any);
        return;
      }

      await activateAccountSession(user, savedToken, dispatch);
      router.replace('/(tabs)' as any);
    } catch (error: any) {
      showError(error?.response?.data?.message || error?.message || 'Session expired. Please sign in again.');
      router.replace('/(auth)/login' as any);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <View style={styles.sensorRing}>
          <Text style={styles.sensorIcon}>🔒</Text>
        </View>

        <Text style={styles.title}>Biometric Verification</Text>
        <Text style={styles.subtitle}>Verify your identity to unlock your saved WebSocket Mobile session</Text>

        <TouchableOpacity onPress={handleBiometricAuth} disabled={verifying} style={styles.primaryButton}>
          {verifying ? (
            <ActivityIndicator color="#ffffff" size="small" />
          ) : (
            <Text style={styles.primaryButtonText}>Unlock Saved Session</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity onPress={() => router.replace('/(auth)/login' as any)}>
          <Text style={styles.fallbackText}>Use Email &amp; Password Instead</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ASTRA_APP.canvas,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  content: {
    alignItems: 'center',
    gap: 16,
    backgroundColor: ASTRA_APP.surfaceSolid,
    borderRadius: ASTRA_APP.radiusModal,
    borderWidth: 1,
    borderColor: ASTRA_APP.border,
    padding: 28,
  },
  sensorRing: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: ASTRA_APP.brandGlow,
    borderWidth: 2,
    borderColor: ASTRA_APP.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sensorIcon: { fontSize: 36 },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    color: ASTRA_APP.textPrimary,
    fontFamily: theme.typography.fontFamily.display,
  },
  subtitle: {
    fontSize: 13,
    color: ASTRA_APP.textMuted,
    textAlign: 'center',
    paddingHorizontal: 12,
  },
  primaryButton: {
    backgroundColor: ASTRA_APP.brand,
    borderRadius: ASTRA_APP.radiusCard,
    paddingVertical: 14,
    paddingHorizontal: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  primaryButtonText: { color: ASTRA_APP.textOnBrand, fontSize: 14, fontWeight: 'bold' },
  fallbackText: { color: ASTRA_APP.brandText, fontSize: 12, fontWeight: 'bold', marginTop: 8 },
});
