import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet
} from 'react-native';
import ModalWrapper from '../ui/ModalWrapper';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

interface OTPVerificationModalProps {
  visible: boolean;
  onClose: () => void;
  target: string;
  type?: 'email' | 'phone';
  mode?: 'verify' | 'login';
  onSuccess?: (data?: any) => void;
}

export const OTPVerificationModal: React.FC<OTPVerificationModalProps> = ({
  visible,
  onClose,
  target,
  type = 'email',
  mode = 'verify',
  onSuccess
}) => {
  const [pin, setPin] = useState<string[]>(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [cooldown, setCooldown] = useState(60);
  const [isSending, setIsSending] = useState(false);

  const inputRefs = useRef<Array<TextInput | null>>([]);

  useEffect(() => {
    let timer: any;
    if (visible && cooldown > 0) {
      timer = setInterval(() => {
        setCooldown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [visible, cooldown]);

  useEffect(() => {
    if (visible) {
      setPin(['', '', '', '', '', '']);
      setErrorMsg('');
      setSuccessMsg('');
    }
  }, [visible]);

  const handlePinChange = (text: string, index: number) => {
    // If text contains multiple digits (e.g. pasted or autofilled from SMS/Email)
    const digitsOnly = text.replace(/\D/g, '');
    if (digitsOnly.length > 1) {
      const newPin = [...pin];
      for (let i = 0; i < 6 && (index + i) < 6 && i < digitsOnly.length; i++) {
        newPin[index + i] = digitsOnly[i];
      }
      setPin(newPin);
      const nextFocus = Math.min(5, index + digitsOnly.length);
      inputRefs.current[nextFocus]?.focus();
      return;
    }

    const newPin = [...pin];
    const char = digitsOnly.slice(-1);
    newPin[index] = char;
    setPin(newPin);

    // Auto-advance to next box if character added
    if (char && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyPress = (e: any, index: number) => {
    if (e.nativeEvent.key === 'Backspace' && !pin[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0 || isSending) return;
    setIsSending(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const res = await axiosClient.post(ENDPOINTS.AUTH.SEND_OTP, {
        target,
        type
      });
      setSuccessMsg(res.data?.message || 'New OTP sent!');
      setCooldown(60);
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || 'Failed to resend OTP.');
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = async () => {
    const code = pin.join('');
    if (code.length < 6) {
      setErrorMsg('Please enter the full 6-digit OTP code.');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const endpoint = mode === 'login' ? ENDPOINTS.AUTH.LOGIN_OTP : ENDPOINTS.AUTH.VERIFY_OTP;
      const res = await axiosClient.post(endpoint, {
        target,
        otp: code
      });

      setSuccessMsg(res.data?.message || 'Success!');
      if (onSuccess) {
        onSuccess(res.data);
      }
      setTimeout(() => {
        onClose();
      }, 800);
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || 'Invalid or expired OTP code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalWrapper
      visible={visible}
      title={mode === 'login' ? 'OTP Verification Login' : 'Enter Verification Code'}
      onClose={onClose}
    >
      <View style={styles.container}>
        <Text style={styles.subtitle}>
          We sent a 6-digit verification code to:
        </Text>
        <Text style={styles.targetText}>{target}</Text>

        <Text style={{ color: '#64748b', fontSize: 11, textAlign: 'center', marginBottom: 14, fontStyle: 'italic' }}>
          (Dev Sandbox: Enter test code <Text style={{ color: '#60a5fa', fontWeight: 'bold' }}>123456</Text> or check server console)
        </Text>

        {/* 6-Digit PIN Inputs */}
        <View style={styles.pinRow}>
          {pin.map((digit, index) => (
            <TextInput
              key={index}
              ref={(ref) => (inputRefs.current[index] = ref)}
              style={[
                styles.pinBox,
                digit !== '' && styles.pinBoxFilled,
                errorMsg !== '' && styles.pinBoxError
              ]}
              keyboardType="number-pad"
              maxLength={index === 0 ? 6 : 1}
              value={digit}
              onChangeText={(text) => handlePinChange(text, index)}
              onKeyPress={(e) => handleKeyPress(e, index)}
              selectTextOnFocus
            />
          ))}
        </View>

        {errorMsg !== '' && <Text style={styles.errorText}>{errorMsg}</Text>}
        {successMsg !== '' && <Text style={styles.successText}>{successMsg}</Text>}

        {/* Action Button */}
        <TouchableOpacity
          onPress={handleSubmit}
          disabled={loading || pin.join('').length < 6}
          style={[
            styles.submitButton,
            pin.join('').length < 6 && styles.submitButtonDisabled
          ]}
        >
          {loading ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.submitButtonText}>
              {mode === 'login' ? 'Verify & Log In' : 'Confirm Code'}
            </Text>
          )}
        </TouchableOpacity>

        {/* Resend Cooldown Row */}
        <View style={styles.resendRow}>
          <Text style={styles.resendLabel}>Didn't receive the code? </Text>
          <TouchableOpacity onPress={handleResendOtp} disabled={cooldown > 0 || isSending}>
            <Text style={[styles.resendLink, cooldown > 0 && styles.resendLinkDisabled]}>
              {isSending ? 'Sending...' : cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </ModalWrapper>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingVertical: 10
  },
  subtitle: {
    color: '#94a3b8',
    fontSize: 13,
    textAlign: 'center'
  },
  targetText: {
    color: '#3b82f6',
    fontWeight: 'bold',
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 20,
    marginTop: 4
  },
  pinRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 18,
    paddingHorizontal: 8
  },
  pinBox: {
    width: 44,
    height: 52,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1.5,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: 'bold',
    color: '#ffffff'
  },
  pinBoxFilled: {
    borderColor: '#3b82f6',
    backgroundColor: 'rgba(59, 130, 246, 0.12)'
  },
  pinBoxError: {
    borderColor: '#ef4444'
  },
  errorText: {
    color: '#ef4444',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 12
  },
  successText: {
    color: '#10b981',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 12
  },
  submitButton: {
    backgroundColor: '#3b82f6',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8
  },
  submitButtonDisabled: {
    opacity: 0.5
  },
  submitButtonText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 15
  },
  resendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 18
  },
  resendLabel: {
    color: '#64748b',
    fontSize: 13
  },
  resendLink: {
    color: '#3b82f6',
    fontWeight: '600',
    fontSize: 13
  },
  resendLinkDisabled: {
    color: '#475569'
  }
});
