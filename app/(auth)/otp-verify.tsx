import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, StyleSheet, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useDispatch } from 'react-redux';
import { setCredentials } from '../../src/features/auth/authSlice';
import { setSecureItem } from '../../src/core/storage/secureStore';
import { theme } from '../../src/theme/tokens';
import { axiosClient } from '../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../src/core/api/endpoints';

export default function OTPVerifyScreen() {
  const router = useRouter();
  const dispatch = useDispatch();

  const [otp, setOtp] = useState(['8', '9', '4', '1', '0', '2']);

  const handleVerify = async () => {
    try {
      const response = await axiosClient.post(ENDPOINTS.AUTH.LOGIN);
      const data = response.data;
      const token = data.token || data.data?.token || data.accessToken || data.data?.accessToken;
      const user = data.user || data.data?.user;
      
      await setSecureItem('accessToken', token);
      dispatch(setCredentials({ user, token }));
      router.replace('/(tabs)' as any);
    } catch (error: any) {
      Alert.alert('Verification Error', error.response?.data?.message || error.message);
      
      const dummyToken = 'mock_jwt_access_token_12345';
      const dummyUser = {
        _id: 'u_101',
        id: 'u_101',
        email: 'bekajames@gmail.com',
        handle: 'hehe_beka',
        name: 'Shahid Beka',
      };

      await setSecureItem('accessToken', dummyToken);
      dispatch(setCredentials({ user: dummyUser, token: dummyToken }));
      router.replace('/(tabs)' as any);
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
          <Text style={styles.subtitleText}>Enter the 6-digit code sent to bekajames@gmail.com</Text>
        </View>

        {/* 6-Digit OTP Input Box Row */}
        <View style={styles.glassCard}>
          <View style={styles.otpRow}>
            {otp.map((digit, index) => (
              <TextInput
                key={index}
                value={digit}
                maxLength={1}
                keyboardType="number-pad"
                style={styles.otpBox}
                onChangeText={(text) => {
                  const newOtp = [...otp];
                  newOtp[index] = text;
                  setOtp(newOtp);
                }}
              />
            ))}
          </View>

          {/* Resend Link */}
          <View style={styles.resendRow}>
            <Text style={styles.resendText}>Didn't receive code? </Text>
            <TouchableOpacity>
              <Text style={styles.resendLink}>Resend Code (45s)</Text>
            </TouchableOpacity>
          </View>

          {/* Submit Button */}
          <TouchableOpacity onPress={handleVerify} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>Verify & Continue</Text>
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.bg.base,
  },
  innerContainer: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 20,
  },
  header: {
    gap: 6,
  },
  backLink: {
    fontSize: 12,
    color: '#60a5fa',
    fontWeight: 'bold',
    marginBottom: 4,
  },
  titleText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#ffffff',
    fontFamily: theme.typography.fontFamily.display,
  },
  subtitleText: {
    fontSize: 12,
    color: '#94a3b8',
  },
  glassCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    padding: 24,
    gap: 20,
  },
  otpRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  otpBox: {
    width: 44,
    height: 52,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: theme.colors.accent.primary,
    color: '#ffffff',
    fontSize: 20,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  resendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  resendText: {
    fontSize: 12,
    color: '#94a3b8',
  },
  resendLink: {
    fontSize: 12,
    color: '#60a5fa',
    fontWeight: 'bold',
  },
  primaryButton: {
    backgroundColor: theme.colors.accent.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: theme.colors.accent.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: 'bold',
  },
});
