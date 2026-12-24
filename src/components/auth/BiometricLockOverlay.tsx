import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { ASTRA_APP } from '../../theme/astraAppTokens';

interface BiometricLockOverlayProps {
  visible: boolean;
  onUnlock: () => void;
}

const getLocalAuthentication = (): any => {
  try {
    return require('expo-local-authentication');
  } catch {
    return null;
  }
};

export const BiometricLockOverlay: React.FC<BiometricLockOverlayProps> = ({
  visible,
  onUnlock,
}) => {
  const [authenticating, setAuthenticating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const hasAutoPromptedRef = useRef(false);

  const handleAuthenticate = async () => {
    if (authenticating) return;
    setAuthenticating(true);
    setErrorMessage(null);

    try {
      const LocalAuth = getLocalAuthentication();
      if (!LocalAuth) {
        setErrorMessage('Biometric authentication is not available on this build.');
        return;
      }

      const hasHardware = await LocalAuth.hasHardwareAsync();
      const isEnrolled = hasHardware ? await LocalAuth.isEnrolledAsync() : false;
      if (!hasHardware || !isEnrolled) {
        setErrorMessage('No biometrics enrolled on this device.');
        return;
      }

      const result = await LocalAuth.authenticateAsync({
        promptMessage: 'Unlock WebSocket',
      });

      if (result?.success) {
        onUnlock();
      } else {
        const authErr = 'error' in result ? result.error : undefined;
        if (authErr === 'user_cancel' || authErr === 'system_cancel') {
          setErrorMessage('Authentication cancelled. Tap below to try again.');
        } else {
          setErrorMessage('Fingerprint not recognized. Please try again.');
        }
      }
    } catch {
      setErrorMessage('Unable to verify biometrics. Please try again.');
    } finally {
      setAuthenticating(false);
    }
  };

  useEffect(() => {
    if (visible) {
      if (!hasAutoPromptedRef.current) {
        hasAutoPromptedRef.current = true;
        handleAuthenticate();
      }
    } else {
      hasAutoPromptedRef.current = false;
      setErrorMessage(null);
      setAuthenticating(false);
    }
  }, [visible]);

  if (!visible) return null;

  return (
    <View style={styles.overlay} pointerEvents="auto">
      <View style={styles.card}>
        <View style={styles.iconContainer}>
          <MaterialIcons name="fingerprint" size={44} color={ASTRA_APP.brandText} />
        </View>

        <Text style={styles.title}>App Locked</Text>
        <Text style={styles.subtitle}>
          Verify your fingerprint to continue using WebSocket
        </Text>

        {errorMessage ? (
          <View style={styles.errorBanner}>
            <MaterialIcons name="error-outline" size={16} color={ASTRA_APP.danger} />
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        <TouchableOpacity
          style={[styles.unlockButton, authenticating && styles.unlockButtonDisabled]}
          onPress={handleAuthenticate}
          disabled={authenticating}
          activeOpacity={0.85}
        >
          {authenticating ? (
            <ActivityIndicator size="small" color={ASTRA_APP.textOnBrand} />
          ) : (
            <MaterialIcons name="lock-open" size={18} color={ASTRA_APP.textOnBrand} />
          )}
          <Text style={styles.unlockButtonText}>
            {authenticating ? 'Verifying...' : 'Unlock with Fingerprint'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    elevation: 9999,
    backgroundColor: ASTRA_APP.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: ASTRA_APP.surfaceSolid,
    borderRadius: ASTRA_APP.radiusModal,
    borderWidth: 1,
    borderColor: ASTRA_APP.border,
    paddingVertical: 32,
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 14,
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: ASTRA_APP.brandGlow,
    borderWidth: 1,
    borderColor: ASTRA_APP.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    color: ASTRA_APP.textPrimary,
    fontSize: 22,
    fontWeight: '700',
  },
  subtitle: {
    color: ASTRA_APP.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: ASTRA_APP.dangerBg,
    borderRadius: ASTRA_APP.radiusSm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    width: '100%',
  },
  errorText: {
    color: ASTRA_APP.danger,
    fontSize: 12,
    flex: 1,
  },
  unlockButton: {
    marginTop: 6,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: ASTRA_APP.brand,
    borderRadius: ASTRA_APP.radiusCard,
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  unlockButtonDisabled: {
    opacity: 0.7,
  },
  unlockButtonText: {
    color: ASTRA_APP.textOnBrand,
    fontSize: 14,
    fontWeight: '700',
  },
});

export default BiometricLockOverlay;
