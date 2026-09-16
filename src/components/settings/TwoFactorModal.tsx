import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  StyleSheet,
  ScrollView
} from 'react-native';
import ModalWrapper from '../ui/ModalWrapper';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

interface TwoFactorModalProps {
  visible: boolean;
  onClose: () => void;
  isEnabled: boolean;
  onSuccess: () => void;
}

export const TwoFactorModal: React.FC<TwoFactorModalProps> = ({
  visible,
  onClose,
  isEnabled,
  onSuccess
}) => {
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<'setup' | 'verify' | 'backup' | 'disable'>('setup');
  
  // Setup data
  const [secret, setSecret] = useState('');
  const [qrCodeUrl, setQrCodeUrl] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [hashedBackupCodes, setHashedBackupCodes] = useState<string[]>([]);
  const [token, setToken] = useState('');
  
  // Disable data
  const [password, setPassword] = useState('');

  const [msg, setMsg] = useState('');
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    if (visible) {
      setMsg('');
      setIsError(false);
      setToken('');
      setPassword('');
      if (isEnabled) {
        setStep('disable');
      } else {
        setStep('setup');
        fetchSetupData();
      }
    }
  }, [visible, isEnabled]);

  const fetchSetupData = async () => {
    setLoading(true);
    setMsg('');
    setIsError(false);
    try {
      const res = await axiosClient.post(ENDPOINTS.AUTH.SETUP_2FA);
      const data = res.data?.data || res.data;
      setSecret(data.secret || '');
      setQrCodeUrl(data.qrCodeUrl || '');
      setBackupCodes(data.backupCodes || []);
      setHashedBackupCodes(data.hashedBackupCodes || []);
    } catch (err: any) {
      setMsg(err.response?.data?.message || 'Failed to initialize 2FA setup.');
      setIsError(true);
    } finally {
      setLoading(false);
    }
  };

  const handleEnable = async () => {
    if (!token || token.trim().length < 6) {
      setMsg('Please enter the 6-digit code from your authenticator app.');
      setIsError(true);
      return;
    }

    setLoading(true);
    setMsg('');
    setIsError(false);
    try {
      await axiosClient.post(ENDPOINTS.AUTH.VERIFY_2FA_SETUP, {
        secret,
        token: token.trim(),
        hashedBackupCodes
      });
      setStep('backup');
      onSuccess();
    } catch (err: any) {
      setMsg(err.response?.data?.message || 'Invalid 6-digit code. Please try again.');
      setIsError(true);
    } finally {
      setLoading(false);
    }
  };

  const handleDisable = async () => {
    if (!password) {
      setMsg('Please enter your current password.');
      setIsError(true);
      return;
    }
    if (!token || token.trim().length < 6) {
      setMsg('Please enter your 6-digit TOTP token.');
      setIsError(true);
      return;
    }

    setLoading(true);
    setMsg('');
    setIsError(false);
    try {
      await axiosClient.post(ENDPOINTS.AUTH.DISABLE_2FA, {
        password,
        token: token.trim()
      });
      onSuccess();
      onClose();
    } catch (err: any) {
      setMsg(err.response?.data?.message || 'Failed to disable 2FA.');
      setIsError(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalWrapper
      visible={visible}
      title={isEnabled ? 'Disable Two-Factor Authentication' : 'Setup Two-Factor Authentication'}
      onClose={onClose}
    >
      <ScrollView contentContainerStyle={styles.container}>
        {loading && step === 'setup' && !qrCodeUrl ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#3b82f6" />
            <Text style={styles.loadingText}>Generating 2FA Secret Key & QR Code...</Text>
          </View>
        ) : step === 'setup' ? (
          <View>
            <Text style={styles.sectionDesc}>
              1. Scan this QR Code with your Authenticator App (Google Authenticator, Authy, or 1Password):
            </Text>

            {qrCodeUrl !== '' && (
              <View style={styles.qrWrapper}>
                <Image source={{ uri: qrCodeUrl }} style={styles.qrImage} resizeMode="contain" />
              </View>
            )}

            <Text style={styles.manualText}>Or enter secret key manually:</Text>
            <View style={styles.secretBox}>
              <Text style={styles.secretText} selectable>{secret}</Text>
            </View>

            <Text style={styles.sectionDesc}>
              2. Enter the 6-digit security code from your app to confirm:
            </Text>

            <TextInput
              style={styles.input}
              placeholder="000000"
              placeholderTextColor="#64748b"
              keyboardType="number-pad"
              maxLength={6}
              value={token}
              onChangeText={setToken}
            />

            {msg !== '' && (
              <Text style={[styles.msgText, isError ? styles.errorText : styles.successText]}>
                {msg}
              </Text>
            )}

            <TouchableOpacity
              onPress={handleEnable}
              disabled={loading || token.length < 6}
              style={[styles.primaryButton, token.length < 6 && styles.buttonDisabled]}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryButtonText}>Verify & Enable 2FA</Text>
              )}
            </TouchableOpacity>
          </View>
        ) : step === 'backup' ? (
          <View>
            <Text style={styles.successHeading}>🎉 2FA Enabled Successfully!</Text>
            <Text style={styles.sectionDesc}>
              Save these emergency recovery codes in a safe place. If you lose access to your phone, you can use these single-use codes to log in:
            </Text>

            <View style={styles.backupGrid}>
              {backupCodes.map((code, idx) => (
                <View key={idx} style={styles.backupChip}>
                  <Text style={styles.backupCodeText}>{code}</Text>
                </View>
              ))}
            </View>

            <TouchableOpacity
              onPress={onClose}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>I Saved My Recovery Codes</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View>
            <Text style={styles.sectionDesc}>
              Enter your password and current 6-digit code to turn off 2FA:
            </Text>

            <Text style={styles.inputLabel}>CURRENT PASSWORD</Text>
            <TextInput
              style={styles.input}
              placeholder="••••••••"
              placeholderTextColor="#64748b"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />

            <Text style={styles.inputLabel}>6-DIGIT TOTP CODE</Text>
            <TextInput
              style={styles.input}
              placeholder="000000"
              placeholderTextColor="#64748b"
              keyboardType="number-pad"
              maxLength={6}
              value={token}
              onChangeText={setToken}
            />

            {msg !== '' && (
              <Text style={[styles.msgText, isError ? styles.errorText : styles.successText]}>
                {msg}
              </Text>
            )}

            <TouchableOpacity
              onPress={handleDisable}
              disabled={loading}
              style={styles.dangerButton}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryButtonText}>Disable 2FA</Text>
              )}
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </ModalWrapper>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingVertical: 10
  },
  centerBox: {
    alignItems: 'center',
    paddingVertical: 40
  },
  loadingText: {
    color: '#94a3b8',
    fontSize: 13,
    marginTop: 12
  },
  sectionDesc: {
    color: '#cbd5e1',
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 12
  },
  qrWrapper: {
    backgroundColor: '#ffffff',
    padding: 12,
    borderRadius: 12,
    alignSelf: 'center',
    marginVertical: 10
  },
  qrImage: {
    width: 180,
    height: 180
  },
  manualText: {
    color: '#94a3b8',
    fontSize: 12,
    marginTop: 8,
    marginBottom: 4
  },
  secretBox: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    alignItems: 'center',
    marginBottom: 16
  },
  secretText: {
    color: '#60a5fa',
    fontWeight: 'bold',
    fontSize: 15,
    letterSpacing: 2
  },
  inputLabel: {
    color: '#94a3b8',
    fontSize: 11,
    fontWeight: 'bold',
    marginBottom: 6,
    marginTop: 10
  },
  input: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#ffffff',
    fontSize: 15,
    marginBottom: 12
  },
  msgText: {
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 12
  },
  errorText: {
    color: '#ef4444'
  },
  successText: {
    color: '#10b981'
  },
  primaryButton: {
    backgroundColor: '#3b82f6',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 6
  },
  dangerButton: {
    backgroundColor: '#ef4444',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 6
  },
  buttonDisabled: {
    opacity: 0.5
  },
  primaryButtonText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 15
  },
  successHeading: {
    color: '#10b981',
    fontWeight: 'bold',
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 12
  },
  backupGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
    marginVertical: 14
  },
  backupChip: {
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    borderColor: 'rgba(59, 130, 246, 0.3)',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    width: '45%',
    alignItems: 'center'
  },
  backupCodeText: {
    color: '#93c5fd',
    fontWeight: 'bold',
    fontSize: 13,
    letterSpacing: 1
  }
});
