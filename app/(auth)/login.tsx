import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, StyleSheet, ActivityIndicator, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { useDispatch } from 'react-redux';
import axios from 'axios';
import { setCredentials } from '../../src/features/auth/authSlice';
import { activateAccountSession } from '../../src/core/auth/sessionLifecycle';
import { setSecureItem, getSecureItem } from '../../src/core/storage/secureStore';
import { theme } from '../../src/theme/tokens';
import { ASTRA_APP } from '../../src/theme/astraAppTokens';
import { authApi } from '../../src/services/api';
import { axiosClient } from '../../src/core/api/axiosClient';
import { ENDPOINTS, getApiBaseUrl, isNgrokUrl } from '../../src/core/api/endpoints';
import { useToast } from '../../src/context/ToastContext';
import ModalWrapper from '../../src/components/ui/ModalWrapper';
import { OTPVerificationModal } from '../../src/components/auth/OTPVerificationModal';
import { GoogleAuthButton } from '../../src/components/auth/GoogleAuthButton';
import { MaterialIcons } from '@expo/vector-icons';

const getLocalAuthentication = (): any => {
  try {
    return require('expo-local-authentication');
  } catch {
    return null;
  }
};

const syncBiometricRefreshToken = async (refreshToken?: string) => {
  if (!refreshToken) return;
  try {
    const bioEnabled = await getSecureItem('biometricEnabled');
    if (bioEnabled === 'true') {
      await setSecureItem('biometricRefreshToken', refreshToken);
    }
  } catch {}
};

export default function LoginScreen() {
  const router = useRouter();
  const dispatch = useDispatch();
  const { showError, showSuccess } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phoneOrEmail, setPhoneOrEmail] = useState('');
  const [authMode, setAuthMode] = useState<'password' | 'otp'>('password');
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Biometric hardware/enrollment detection
  const [biometricsAvailable, setBiometricsAvailable] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState('Unlock with Biometrics');
  const [biometricLoading, setBiometricLoading] = useState(false);
  const [hasActiveSessionForBiometric, setHasActiveSessionForBiometric] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const LocalAuth = getLocalAuthentication();
        if (!LocalAuth) {
          if (mounted) {
            setBiometricsAvailable(false);
            setHasActiveSessionForBiometric(false);
          }
          return;
        }
        const hasHardware = await LocalAuth.hasHardwareAsync();
        const isEnrolled = hasHardware ? await LocalAuth.isEnrolledAsync() : false;
        const [accessToken, bioEnabled] = await Promise.all([
          getSecureItem('accessToken'),
          getSecureItem('biometricEnabled'),
        ]);
        if (!mounted) return;
        setBiometricsAvailable(hasHardware && isEnrolled);
        setHasActiveSessionForBiometric(Boolean(accessToken) && bioEnabled === 'true' && hasHardware && isEnrolled);
        if (hasHardware) {
          const types = await LocalAuth.supportedAuthenticationTypesAsync();
          if (LocalAuth.AuthenticationType?.FINGERPRINT && types.includes(LocalAuth.AuthenticationType.FINGERPRINT)) {
            setBiometricLabel('Unlock with Fingerprint');
          } else {
            setBiometricLabel('Unlock with Biometrics');
          }
        }
      } catch {
        if (mounted) {
          setBiometricsAvailable(false);
          setHasActiveSessionForBiometric(false);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleBiometricUnlock = async () => {
    if (biometricLoading) return;
    setBiometricLoading(true);
    try {
      const bioEnabled = await getSecureItem('biometricEnabled');
      const bioRefreshToken = await getSecureItem('biometricRefreshToken');
      let savedToken = await getSecureItem('accessToken');

      if (bioEnabled !== 'true' || (!bioRefreshToken && !savedToken)) {
        showError('Enable Biometric Login in Profile → Settings first.');
        return;
      }

      const LocalAuth = getLocalAuthentication();
      if (!LocalAuth) {
        showError('Biometric authentication is not available on this build.');
        return;
      }

      const hasHardware = await LocalAuth.hasHardwareAsync();
      const isEnrolled = hasHardware ? await LocalAuth.isEnrolledAsync() : false;
      if (!hasHardware || !isEnrolled) {
        showError('Biometrics not enrolled on this device. Please log in with your password.');
        return;
      }
      const result = await LocalAuth.authenticateAsync({
        promptMessage: 'Unlock WebSocket Mobile',
        cancelLabel: 'Use Password',
        fallbackLabel: 'Use Passcode',
      });
      if (!result.success) {
        const authErr = 'error' in result ? result.error : undefined;
        if (authErr !== 'user_cancel' && authErr !== 'system_cancel') {
          showError('Biometric authentication failed.');
        }
        return;
      }

      if (!savedToken && bioRefreshToken) {
        const refreshBaseUrl = getApiBaseUrl();
        const refreshRes = await axios.post(
          `${refreshBaseUrl}${ENDPOINTS.AUTH.REFRESH}`,
          { refreshToken: bioRefreshToken },
          {
            timeout: 8000,
            ...(isNgrokUrl(refreshBaseUrl)
              ? { headers: { 'ngrok-skip-browser-warning': 'true' } }
              : {}),
          }
        );
        const refreshPayload = refreshRes.data?.data || refreshRes.data || {};
        const newAccessToken = refreshPayload.accessToken || refreshPayload.token;
        const newRefreshToken = refreshPayload.refreshToken;
        if (!newAccessToken) {
          showError('Saved session expired. Please log in with your password.');
          return;
        }
        savedToken = newAccessToken;
        await setSecureItem('accessToken', newAccessToken);
        await setSecureItem('refreshToken', newRefreshToken || bioRefreshToken);
        if (newRefreshToken) {
          await setSecureItem('biometricRefreshToken', newRefreshToken);
        }
      }

      if (!savedToken) {
        showError('No saved session found. Please log in with your password first.');
        return;
      }

      const meRes = await axiosClient.get(ENDPOINTS.AUTH.ME);
      const user = meRes.data?.user || meRes.data?.data?.user || meRes.data?.data || meRes.data;
      if (!user || (!user._id && !user.id)) {
        showError('Saved session expired. Please log in with your password.');
        return;
      }
      await setSecureItem('rememberSession', rememberMe ? 'true' : 'false');
      const { socketClient } = await import('../../src/core/socket/socketClient');
      const { registerSocketEventBus } = await import('../../src/core/socket/socketEventBus');
      const { store: reduxStore } = await import('../../src/store');
      await activateAccountSession(user, savedToken, dispatch);
      socketClient.connect(savedToken);
      registerSocketEventBus(reduxStore);
      showSuccess('Unlocked with biometrics!');
      router.replace('/(tabs)' as any);
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Saved session expired. Please log in with your password.');
    } finally {
      setBiometricLoading(false);
    }
  };

  // OTP Login State
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [otpTarget, setOtpTarget] = useState('');
  const [otpSending, setOtpSending] = useState(false);

  // Forgot Password Modal State
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotMethod, setForgotMethod] = useState<'otp' | 'questions'>('otp');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtpCode, setForgotOtpCode] = useState('');
  const [forgotOtpSent, setForgotOtpSent] = useState(false);
  const [forgotStep, setForgotStep] = useState<'email' | 'questions'>('email');
  const [forgotQuestions, setForgotQuestions] = useState<string[]>([]);
  const [forgotAnswers, setForgotAnswers] = useState<string[]>([]);
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [showForgotNewPass, setShowForgotNewPass] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotMsg, setForgotMsg] = useState('');
  const [forgotIsError, setForgotIsError] = useState(false);

  const handleOpenForgotModal = () => {
    setForgotEmail((email || phoneOrEmail).trim());
    setForgotMethod('otp');
    setForgotOtpCode('');
    setForgotOtpSent(false);
    setForgotStep('email');
    setForgotQuestions([]);
    setForgotAnswers([]);
    setForgotNewPassword('');
    setForgotConfirmPassword('');
    setForgotMsg('');
    setForgotIsError(false);
    setShowForgotModal(true);
  };

  const handleFetchQuestions = async () => {
    if (!forgotEmail.trim()) {
      setForgotMsg('Please enter your email address.');
      setForgotIsError(true);
      return;
    }
    setForgotLoading(true);
    setForgotMsg('');
    setForgotIsError(false);
    try {
      const res = await axiosClient.post(ENDPOINTS.AUTH.FORGOT_PASSWORD, { email: forgotEmail.trim() });
      const fetched = res.data?.data?.questions || res.data?.questions || [];
      if (fetched.length === 0) {
        setForgotMsg('No security questions found for this account.');
        setForgotIsError(true);
      } else {
        setForgotQuestions(fetched);
        setForgotAnswers(new Array(fetched.length).fill(''));
        setForgotStep('questions');
      }
    } catch (err: any) {
      setForgotMsg(err.response?.data?.message || err.response?.data?.error || 'Failed to fetch security questions.');
      setForgotIsError(true);
    } finally {
      setForgotLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (forgotAnswers.some(a => !a.trim())) {
      setForgotMsg('Please answer all security questions.');
      setForgotIsError(true);
      return;
    }
    if (!forgotNewPassword || !forgotConfirmPassword) {
      setForgotMsg('Please enter and confirm your new password.');
      setForgotIsError(true);
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      setForgotMsg('Passwords do not match.');
      setForgotIsError(true);
      return;
    }
    if (forgotNewPassword.length < 8) {
      setForgotMsg('New password must be at least 8 characters.');
      setForgotIsError(true);
      return;
    }

    setForgotLoading(true);
    setForgotMsg('');
    setForgotIsError(false);
    try {
      await axiosClient.post(ENDPOINTS.AUTH.RESET_PASSWORD_QUESTIONS, {
        email: forgotEmail.trim(),
        answers: forgotAnswers,
        newPassword: forgotNewPassword
      });
      showSuccess('Password reset successfully! You can now log in.');
      setShowForgotModal(false);
    } catch (err: any) {
      setForgotMsg(err.response?.data?.message || err.response?.data?.error || 'Failed to reset password.');
      setForgotIsError(true);
    } finally {
      setForgotLoading(false);
    }
  };

  const handleSendForgotOtp = async () => {
    if (!forgotEmail.trim()) {
      setForgotMsg('Please enter your account email address.');
      setForgotIsError(true);
      return;
    }
    setForgotLoading(true);
    setForgotMsg('');
    setForgotIsError(false);
    try {
      const res = await axiosClient.post(ENDPOINTS.AUTH.SEND_OTP, {
        target: forgotEmail.trim(),
        type: 'email'
      });
      setForgotOtpSent(true);
      setForgotMsg(res.data?.message || 'Verification OTP sent to your email! Enter the 6-digit code and your new password.');
      setForgotIsError(false);
    } catch (err: any) {
      setForgotMsg(err.response?.data?.message || 'Failed to send OTP to email.');
      setForgotIsError(true);
    } finally {
      setForgotLoading(false);
    }
  };

  const handleResetPasswordWithOtp = async () => {
    if (!forgotOtpCode || forgotOtpCode.trim().length < 6) {
      setForgotMsg('Please enter the full 6-digit OTP code.');
      setForgotIsError(true);
      return;
    }
    if (!forgotNewPassword || !forgotConfirmPassword) {
      setForgotMsg('Please enter and confirm your new password.');
      setForgotIsError(true);
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      setForgotMsg('Passwords do not match.');
      setForgotIsError(true);
      return;
    }
    if (forgotNewPassword.length < 6) {
      setForgotMsg('New password must be at least 6 characters.');
      setForgotIsError(true);
      return;
    }

    setForgotLoading(true);
    setForgotMsg('');
    setForgotIsError(false);
    try {
      await axiosClient.post(ENDPOINTS.AUTH.RESET_PASSWORD_OTP, {
        email: forgotEmail.trim(),
        otp: forgotOtpCode.trim(),
        newPassword: forgotNewPassword
      });
      showSuccess('Password reset successfully! You can now log in.');
      setShowForgotModal(false);
    } catch (err: any) {
      setForgotMsg(err.response?.data?.message || err.response?.data?.error || 'Failed to reset password with OTP.');
      setForgotIsError(true);
    } finally {
      setForgotLoading(false);
    }
  };

  const handleSendLoginOtp = async () => {
    const target = email.trim();
    if (!target) {
      showError('Please enter your email address first.');
      return;
    }
    setOtpSending(true);
    try {
      const res = await axiosClient.post(ENDPOINTS.AUTH.SEND_OTP, {
        target,
        type: 'email'
      });
      setOtpTarget(target);
      setShowOtpModal(true);
      if (res.data?.channel === 'console_sandbox' || res.data?.message?.includes('123456') || res.data?.sandbox) {
        showSuccess('Test Mode: Enter bypass code 123456 to verify.');
      } else {
        showSuccess(res.data?.message || 'OTP code sent to your email address!');
      }
    } catch (err: any) {
      showError(err.response?.data?.message || 'Failed to send OTP code.');
    } finally {
      setOtpSending(false);
    }
  };

  const handleOtpLoginSuccess = async (data: any) => {
    if (data?.isNewUser) {
      showSuccess('Email verified! Please complete registration to set up your profile.');
      router.push({
        pathname: '/(auth)/register',
        params: { email: data.email || otpTarget }
      } as any);
      return;
    }

    const token = data?.token || data?.accessToken;
    const refreshToken = data?.refreshToken || data?.data?.refreshToken;
    const user = data?.user;
    if (token && user) {
      await setSecureItem('accessToken', token);
      if (refreshToken) await setSecureItem('refreshToken', refreshToken);
      await syncBiometricRefreshToken(refreshToken);
      await setSecureItem('rememberSession', rememberMe ? 'true' : 'false');
      const { socketClient } = await import('../../src/core/socket/socketClient');
      const { registerSocketEventBus } = await import('../../src/core/socket/socketEventBus');
      const { store: reduxStore } = await import('../../src/store');
      await activateAccountSession(user, token, dispatch);
      socketClient.connect(token);
      registerSocketEventBus(reduxStore);
      showSuccess('Logged in via OTP successfully!');
      router.replace('/(tabs)' as any);
    }
  };

  // 2FA Challenge State
  const [show2FALoginModal, setShow2FALoginModal] = useState(false);
  const [temp2FAToken, setTemp2FAToken] = useState('');
  const [login2FACode, setLogin2FACode] = useState('');
  const [login2FALoading, setLogin2FALoading] = useState(false);

  const handleVerify2FALogin = async () => {
    if (!login2FACode.trim() || login2FACode.trim().length < 6) {
      showError('Please enter your 6-digit 2FA code or recovery code.');
      return;
    }
    setLogin2FALoading(true);
    try {
      const res = await axiosClient.post(ENDPOINTS.AUTH.LOGIN_VERIFY_2FA, {
        tempToken: temp2FAToken,
        token: login2FACode.trim()
      });
      const token = res.data?.data?.token || res.data?.token;
      const refreshToken = res.data?.data?.refreshToken || res.data?.refreshToken;
      const user = res.data?.data?.user || res.data?.user;
      if (token && user) {
        await setSecureItem('accessToken', token);
        if (refreshToken) await setSecureItem('refreshToken', refreshToken);
        await syncBiometricRefreshToken(refreshToken);
        await setSecureItem('rememberSession', rememberMe ? 'true' : 'false');
      const { socketClient } = await import('../../src/core/socket/socketClient');
        const { registerSocketEventBus } = await import('../../src/core/socket/socketEventBus');
        const { store: reduxStore } = await import('../../src/store');
        await activateAccountSession(user, token, dispatch);
        socketClient.connect(token);
        registerSocketEventBus(reduxStore);
        setShow2FALoginModal(false);
        showSuccess('2FA Verification successful!');
        router.replace('/(tabs)' as any);
      }
    } catch (err: any) {
      showError(err.response?.data?.message || 'Invalid 2FA code or recovery token.');
    } finally {
      setLogin2FALoading(false);
    }
  };

  const handleLogin = async () => {
    if (!email || !password) return;
    setLoading(true);

    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanPassword = password.trim();

      const data = await authApi.login(cleanEmail, cleanPassword);

      if (data.requires2FA || data.data?.requires2FA) {
        setTemp2FAToken(data.tempToken || data.data?.tempToken);
        setShow2FALoginModal(true);
        showSuccess('Please enter the 6-digit TOTP code from your authenticator app.');
        return;
      }

      const token = data.token || data.data?.token || data.accessToken || data.data?.accessToken;
      const refreshToken = data.refreshToken || data.data?.refreshToken;
      const user = data.user || data.data?.user;

      if (token) await setSecureItem('accessToken', token);
      if (refreshToken) await setSecureItem('refreshToken', refreshToken);
      await syncBiometricRefreshToken(refreshToken);
      await setSecureItem('rememberSession', rememberMe ? 'true' : 'false');
      const { socketClient } = await import('../../src/core/socket/socketClient');
      const { registerSocketEventBus } = await import('../../src/core/socket/socketEventBus');
      const { store: reduxStore } = await import('../../src/store');
      await activateAccountSession(user, token, dispatch);
      socketClient.connect(token);
      registerSocketEventBus(reduxStore);
      router.replace('/(tabs)' as any);
    } catch (err: any) {
      console.error('Login error:', err);
      const backendMessage = err.response?.data?.message || err.response?.data?.error || (typeof err.response?.data === 'string' ? err.response?.data : err.message) || 'Unknown error occurred';
      const targetUrl = err.config?.url ? `${err.config.baseURL || ''}${err.config.url}` : 'backend';
      showError(`Login Failed: ${backendMessage}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Branding Logo Card */}
        <View style={styles.brandingBox}>
          <View style={styles.logoBadge}>
            <Text style={styles.logoText}>W</Text>
          </View>
          <Text style={styles.titleText}>Welcome back!</Text>
          <Text style={styles.subtitleText}>Log in to your account to continue.</Text>
        </View>

        {/* Glass Card Form */}
        <View style={styles.glassCard}>
          {/* Email Field */}
          <View style={styles.fieldContainer}>
            <Text style={styles.label}>EMAIL ADDRESS OR HANDLE</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="name@domain.com"
              placeholderTextColor="#64748b"
              keyboardType="email-address"
              autoCapitalize="none"
              style={styles.glassInput}
            />
          </View>

          {/* Password Field */}
          <View style={styles.fieldContainer}>
            <View style={styles.passwordHeader}>
              <Text style={styles.label}>PASSWORD</Text>
              <TouchableOpacity onPress={handleOpenForgotModal}>
                <Text style={styles.forgotText}>Forgot?</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.passwordInputWrapper}>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor="#64748b"
                secureTextEntry={!showPassword}
                style={styles.passwordInput}
              />
              <TouchableOpacity 
                style={styles.eyeIconContainer}
                onPress={() => setShowPassword(!showPassword)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <MaterialIcons
                  name={showPassword ? 'visibility-off' : 'visibility'}
                  size={20}
                  color="#94a3b8"
                />
              </TouchableOpacity>
            </View>
          </View>

          {/* Remember Me Toggle */}
          <TouchableOpacity
            onPress={() => setRememberMe(!rememberMe)}
            style={styles.checkboxRow}
          >
            <View style={[styles.checkbox, rememberMe && styles.checkboxActive]}>
              {rememberMe && <Text style={styles.checkmark}>✓</Text>}
            </View>
            <Text style={styles.checkboxLabel}>Remember session on this device</Text>
          </TouchableOpacity>

          {/* Sign In Primary CTA */}
          <TouchableOpacity
            onPress={handleLogin}
            disabled={loading || otpSending}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>
              {loading ? 'Logging In...' : 'Log In'}
            </Text>
          </TouchableOpacity>

          {/* Instant Email OTP Login Secondary CTA */}
          <TouchableOpacity
            onPress={handleSendLoginOtp}
            disabled={otpSending || loading}
            style={{
              backgroundColor: 'rgba(59, 130, 246, 0.12)',
              borderColor: 'rgba(59, 130, 246, 0.3)',
              borderWidth: 1,
              borderRadius: 12,
              paddingVertical: 12,
              alignItems: 'center',
              marginTop: 10
            }}
          >
            {otpSending ? (
              <ActivityIndicator color="#3b82f6" />
            ) : (
              <Text style={{ color: '#3b82f6', fontWeight: 'bold', fontSize: 14 }}>
                ✉️ Send 6-Digit Email OTP Code
              </Text>
            )}
          </TouchableOpacity>

          {/* Divider */}
          <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 6 }}>
            <View style={{ flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.1)' }} />
            <Text style={{ color: '#64748b', fontSize: 11, marginHorizontal: 12, fontWeight: '600' }}>OR</Text>
            <View style={{ flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.1)' }} />
          </View>

          {/* Google Sign In CTA */}
          <GoogleAuthButton mode="signin" />
        </View>

        {/* Biometric Link */}
        {hasActiveSessionForBiometric && (
          <TouchableOpacity
            onPress={handleBiometricUnlock}
            disabled={biometricLoading}
            style={styles.biometricButton}
          >
            <Text style={styles.biometricButtonText}>
              {biometricLoading ? 'Verifying...' : `🔒 ${biometricsAvailable ? biometricLabel : 'Unlock with Biometrics'}`}
            </Text>
          </TouchableOpacity>
        )}

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>Don't have an account? </Text>
          <TouchableOpacity onPress={() => router.push('/(auth)/register' as any)}>
            <Text style={styles.registerLink}>Sign Up</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Forgot Password Modal */}
      <ModalWrapper
        visible={showForgotModal}
        title="Reset Account Password"
        onClose={() => setShowForgotModal(false)}
      >
        {/* Method Toggle: Email OTP vs Security Questions */}
        <View style={{ flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 10, padding: 3, marginBottom: 14 }}>
          <TouchableOpacity
            onPress={() => { setForgotMethod('otp'); setForgotMsg(''); }}
            style={{
              flex: 1,
              paddingVertical: 8,
              borderRadius: 8,
              backgroundColor: forgotMethod === 'otp' ? '#3b82f6' : 'transparent',
              alignItems: 'center'
            }}
          >
            <Text style={{ color: forgotMethod === 'otp' ? '#fff' : '#94a3b8', fontSize: 13, fontWeight: '600' }}>
              ✉️ Email OTP
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => { setForgotMethod('questions'); setForgotMsg(''); }}
            style={{
              flex: 1,
              paddingVertical: 8,
              borderRadius: 8,
              backgroundColor: forgotMethod === 'questions' ? '#3b82f6' : 'transparent',
              alignItems: 'center'
            }}
          >
            <Text style={{ color: forgotMethod === 'questions' ? '#fff' : '#94a3b8', fontSize: 13, fontWeight: '600' }}>
              🔐 Security Questions
            </Text>
          </TouchableOpacity>
        </View>

        {forgotMethod === 'otp' ? (
          <View>
            {!forgotOtpSent ? (
              <View>
                <Text style={{ color: '#94a3b8', fontSize: 13, marginBottom: 14 }}>
                  Enter your account email address. We will send a 6-digit verification code to reset your password:
                </Text>
                <TextInput
                  style={{
                    backgroundColor: 'rgba(255,255,255,0.06)',
                    borderColor: 'rgba(255,255,255,0.12)',
                    borderWidth: 1,
                    borderRadius: 12,
                    paddingHorizontal: 14,
                    paddingVertical: 12,
                    color: '#fff',
                    fontSize: 14,
                    marginBottom: 14
                  }}
                  placeholder="name@domain.com"
                  placeholderTextColor="#64748b"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={forgotEmail}
                  onChangeText={setForgotEmail}
                />
                {forgotMsg !== '' && (
                  <Text style={{ color: forgotIsError ? '#ef4444' : '#10b981', fontSize: 13, marginBottom: 12, textAlign: 'center' }}>
                    {forgotMsg}
                  </Text>
                )}
                <TouchableOpacity
                  onPress={handleSendForgotOtp}
                  disabled={forgotLoading}
                  style={{
                    backgroundColor: '#3b82f6',
                    paddingVertical: 12,
                    borderRadius: 12,
                    alignItems: 'center',
                    marginTop: 4
                  }}
                >
                  {forgotLoading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 14 }}>Send 6-Digit OTP</Text>
                  )}
                </TouchableOpacity>
              </View>
            ) : (
              <View>
                <TouchableOpacity
                  onPress={() => { setForgotOtpSent(false); setForgotMsg(''); }}
                  style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14, gap: 4 }}
                >
                  <MaterialIcons name="arrow-back" size={18} color="#3b82f6" />
                  <Text style={{ color: '#3b82f6', fontSize: 13, fontWeight: '600' }}>Change Email</Text>
                </TouchableOpacity>

                <Text style={{ color: '#94a3b8', fontSize: 12, marginBottom: 12 }}>
                  Enter the 6-digit code sent to <Text style={{ color: '#fff', fontWeight: 'bold' }}>{forgotEmail}</Text> and your new password:
                </Text>

                <TextInput
                  style={{
                    backgroundColor: 'rgba(255,255,255,0.06)',
                    borderColor: 'rgba(255,255,255,0.12)',
                    borderWidth: 1,
                    borderRadius: 12,
                    paddingHorizontal: 14,
                    paddingVertical: 12,
                    color: '#60a5fa',
                    fontSize: 20,
                    fontWeight: 'bold',
                    letterSpacing: 6,
                    textAlign: 'center',
                    marginBottom: 14
                  }}
                  placeholder="------"
                  placeholderTextColor="#64748b"
                  keyboardType="number-pad"
                  maxLength={6}
                  value={forgotOtpCode}
                  onChangeText={setForgotOtpCode}
                />

                <View style={{ position: 'relative', marginBottom: 12 }}>
                  <TextInput
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.06)',
                      borderColor: 'rgba(255,255,255,0.12)',
                      borderWidth: 1,
                      borderRadius: 12,
                      paddingHorizontal: 14,
                      paddingVertical: 12,
                      paddingRight: 44,
                      color: '#fff',
                      fontSize: 14
                    }}
                    placeholder="New Password (min 6 chars)"
                    placeholderTextColor="#64748b"
                    secureTextEntry={!showForgotNewPass}
                    value={forgotNewPassword}
                    onChangeText={setForgotNewPassword}
                  />
                  <TouchableOpacity
                    onPress={() => setShowForgotNewPass(!showForgotNewPass)}
                    style={{ position: 'absolute', right: 12, height: '100%', justifyContent: 'center' }}
                  >
                    <MaterialIcons name={showForgotNewPass ? 'visibility' : 'visibility-off'} size={20} color="#64748b" />
                  </TouchableOpacity>
                </View>

                <TextInput
                  style={{
                    backgroundColor: 'rgba(255,255,255,0.06)',
                    borderColor: 'rgba(255,255,255,0.12)',
                    borderWidth: 1,
                    borderRadius: 12,
                    paddingHorizontal: 14,
                    paddingVertical: 12,
                    color: '#fff',
                    fontSize: 14,
                    marginBottom: 12
                  }}
                  placeholder="Confirm New Password"
                  placeholderTextColor="#64748b"
                  secureTextEntry={!showForgotNewPass}
                  value={forgotConfirmPassword}
                  onChangeText={setForgotConfirmPassword}
                />

                {forgotMsg !== '' && (
                  <Text style={{ color: forgotIsError ? '#ef4444' : '#10b981', fontSize: 13, marginBottom: 12, textAlign: 'center' }}>
                    {forgotMsg}
                  </Text>
                )}

                <TouchableOpacity
                  onPress={handleResetPasswordWithOtp}
                  disabled={forgotLoading}
                  style={{
                    backgroundColor: '#3b82f6',
                    paddingVertical: 12,
                    borderRadius: 12,
                    alignItems: 'center',
                    marginTop: 4
                  }}
                >
                  {forgotLoading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 14 }}>Reset Password</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleSendForgotOtp}
                  disabled={forgotLoading}
                  style={{ marginTop: 12, alignItems: 'center' }}
                >
                  <Text style={{ color: '#94a3b8', fontSize: 12 }}>Didn't receive code? <Text style={{ color: '#3b82f6' }}>Resend OTP</Text></Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        ) : (
          /* Security Questions Flow */
          <View>
            {forgotStep === 'email' ? (
              <View>
                <Text style={{ color: '#94a3b8', fontSize: 13, marginBottom: 14 }}>
                  Enter your account email address to retrieve your security questions:
                </Text>
                <TextInput
                  style={{
                    backgroundColor: 'rgba(255,255,255,0.06)',
                    borderColor: 'rgba(255,255,255,0.12)',
                    borderWidth: 1,
                    borderRadius: 12,
                    paddingHorizontal: 14,
                    paddingVertical: 12,
                    color: '#fff',
                    fontSize: 14,
                    marginBottom: 14
                  }}
                  placeholder="name@domain.com"
                  placeholderTextColor="#64748b"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={forgotEmail}
                  onChangeText={setForgotEmail}
                />
                {forgotMsg !== '' && (
                  <Text style={{ color: forgotIsError ? '#ef4444' : '#10b981', fontSize: 13, marginBottom: 12, textAlign: 'center' }}>
                    {forgotMsg}
                  </Text>
                )}
                <TouchableOpacity
                  onPress={handleFetchQuestions}
                  disabled={forgotLoading}
                  style={{
                    backgroundColor: '#3b82f6',
                    paddingVertical: 12,
                    borderRadius: 12,
                    alignItems: 'center',
                    marginTop: 4
                  }}
                >
                  {forgotLoading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 14 }}>Continue to Questions</Text>
                  )}
                </TouchableOpacity>
              </View>
            ) : (
              <View>
                <TouchableOpacity
                  onPress={() => { setForgotStep('email'); setForgotMsg(''); }}
                  style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14, gap: 4 }}
                >
                  <MaterialIcons name="arrow-back" size={18} color="#3b82f6" />
                  <Text style={{ color: '#3b82f6', fontSize: 13, fontWeight: '600' }}>Change Email</Text>
                </TouchableOpacity>

                <Text style={{ color: '#94a3b8', fontSize: 12, marginBottom: 12 }}>
                  Answer security questions for <Text style={{ color: '#fff', fontWeight: 'bold' }}>{forgotEmail}</Text>:
                </Text>

                {forgotQuestions.map((q, idx) => (
                  <View key={idx} style={{ marginBottom: 12 }}>
                    <Text style={{ color: '#fff', fontSize: 13, fontWeight: '600', marginBottom: 4 }}>
                      Q{idx + 1}: {q}
                    </Text>
                    <TextInput
                      style={{
                        backgroundColor: 'rgba(255,255,255,0.06)',
                        borderColor: 'rgba(255,255,255,0.12)',
                        borderWidth: 1,
                        borderRadius: 12,
                        paddingHorizontal: 14,
                        paddingVertical: 12,
                        color: '#fff',
                        fontSize: 14
                      }}
                      placeholder="Your Answer"
                      placeholderTextColor="#64748b"
                      value={forgotAnswers[idx] || ''}
                      onChangeText={(val) => {
                        const updated = [...forgotAnswers];
                        updated[idx] = val;
                        setForgotAnswers(updated);
                      }}
                    />
                  </View>
                ))}

                <View style={{ position: 'relative', marginTop: 4, marginBottom: 12 }}>
                  <TextInput
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.06)',
                      borderColor: 'rgba(255,255,255,0.12)',
                      borderWidth: 1,
                      borderRadius: 12,
                      paddingHorizontal: 14,
                      paddingVertical: 12,
                      paddingRight: 44,
                      color: '#fff',
                      fontSize: 14
                    }}
                    placeholder="New Password (min 8 chars)"
                    placeholderTextColor="#64748b"
                    secureTextEntry={!showForgotNewPass}
                    value={forgotNewPassword}
                    onChangeText={setForgotNewPassword}
                  />
                  <TouchableOpacity
                    onPress={() => setShowForgotNewPass(!showForgotNewPass)}
                    style={{ position: 'absolute', right: 12, height: '100%', justifyContent: 'center' }}
                  >
                    <MaterialIcons name={showForgotNewPass ? 'visibility' : 'visibility-off'} size={20} color="#64748b" />
                  </TouchableOpacity>
                </View>

                <TextInput
                  style={{
                    backgroundColor: 'rgba(255,255,255,0.06)',
                    borderColor: 'rgba(255,255,255,0.12)',
                    borderWidth: 1,
                    borderRadius: 12,
                    paddingHorizontal: 14,
                    paddingVertical: 12,
                    color: '#fff',
                    fontSize: 14,
                    marginBottom: 12
                  }}
                  placeholder="Confirm New Password"
                  placeholderTextColor="#64748b"
                  secureTextEntry={!showForgotNewPass}
                  value={forgotConfirmPassword}
                  onChangeText={setForgotConfirmPassword}
                />

                {forgotMsg !== '' && (
                  <Text style={{ color: forgotIsError ? '#ef4444' : '#10b981', fontSize: 13, marginBottom: 12, textAlign: 'center' }}>
                    {forgotMsg}
                  </Text>
                )}

                <TouchableOpacity
                  onPress={handleResetPassword}
                  disabled={forgotLoading}
                  style={{
                    backgroundColor: '#3b82f6',
                    paddingVertical: 12,
                    borderRadius: 12,
                    alignItems: 'center',
                    marginTop: 4
                  }}
                >
                  {forgotLoading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 14 }}>Reset Password</Text>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
      </ModalWrapper>

      {/* 2FA Login Challenge Modal */}
      <ModalWrapper
        visible={show2FALoginModal}
        title="2-Factor Authentication Required"
        onClose={() => setShow2FALoginModal(false)}
      >
        <View>
          <Text style={{ color: '#94a3b8', fontSize: 13, marginBottom: 14 }}>
            Enter the 6-digit code from your authenticator app (or an 8-character recovery code):
          </Text>
          <TextInput
            style={{
              backgroundColor: 'rgba(255,255,255,0.06)',
              borderColor: 'rgba(255,255,255,0.12)',
              borderWidth: 1,
              borderRadius: 12,
              paddingHorizontal: 14,
              paddingVertical: 12,
              color: '#fff',
              fontSize: 18,
              fontWeight: 'bold',
              letterSpacing: 4,
              textAlign: 'center',
              marginBottom: 16
            }}
            placeholder="000000"
            placeholderTextColor="#64748b"
            keyboardType="default"
            autoCapitalize="characters"
            maxLength={10}
            value={login2FACode}
            onChangeText={setLogin2FACode}
          />
          <TouchableOpacity
            onPress={handleVerify2FALogin}
            disabled={login2FALoading || login2FACode.length < 6}
            style={{
              backgroundColor: '#3b82f6',
              paddingVertical: 14,
              borderRadius: 12,
              alignItems: 'center',
              opacity: login2FACode.length < 6 ? 0.5 : 1
            }}
          >
            {login2FALoading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 14 }}>Verify & Continue</Text>
            )}
          </TouchableOpacity>
        </View>
      </ModalWrapper>

      {/* OTP Verification Modal */}
      <OTPVerificationModal
        visible={showOtpModal}
        onClose={() => setShowOtpModal(false)}
        target={otpTarget}
        type={otpTarget.includes('@') ? 'email' : 'phone'}
        mode="login"
        onSuccess={handleOtpLoginSuccess}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ASTRA_APP.canvas,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 36,
    gap: 20,
  },
  innerContainer: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 20,
  },
  brandingBox: {
    alignItems: 'center',
    gap: 8,
  },
  logoBadge: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: ASTRA_APP.brand,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: ASTRA_APP.brand,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 8,
  },
  logoText: {
    fontSize: 32,
    fontWeight: 'bold',
    color: ASTRA_APP.textOnBrand,
    fontFamily: theme.typography.fontFamily.display,
  },
  titleText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: ASTRA_APP.textPrimary,
    fontFamily: theme.typography.fontFamily.display,
  },
  subtitleText: {
    fontSize: 13,
    color: ASTRA_APP.textMuted,
    textAlign: 'center',
  },
  glassCard: {
    backgroundColor: ASTRA_APP.surfaceSolid,
    borderRadius: ASTRA_APP.radiusModal,
    borderWidth: 1,
    borderColor: ASTRA_APP.border,
    padding: 20,
    gap: 16,
  },
  fieldContainer: {
    gap: 6,
  },
  label: {
    fontSize: 10.5,
    fontWeight: '700',
    color: ASTRA_APP.textSecondary,
    letterSpacing: 0.8,
  },
  passwordHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  forgotText: {
    fontSize: 11.5,
    color: ASTRA_APP.brandText,
    fontWeight: '600',
  },
  glassInput: {
    backgroundColor: ASTRA_APP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_APP.border,
    borderRadius: ASTRA_APP.radiusCard,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: ASTRA_APP.textPrimary,
    fontSize: 14,
  },
  passwordInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ASTRA_APP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_APP.border,
    borderRadius: ASTRA_APP.radiusCard,
  },
  passwordInput: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: ASTRA_APP.textPrimary,
    fontSize: 14,
  },
  eyeIconContainer: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  eyeIconText: {
    fontSize: 16,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: ASTRA_APP.borderStrong,
    backgroundColor: ASTRA_APP.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: {
    backgroundColor: ASTRA_APP.brand,
    borderColor: ASTRA_APP.brand,
  },
  checkmark: {
    color: ASTRA_APP.textOnBrand,
    fontSize: 11,
    fontWeight: 'bold',
  },
  checkboxLabel: {
    fontSize: 12,
    color: ASTRA_APP.textSecondary,
  },
  primaryButton: {
    backgroundColor: ASTRA_APP.brand,
    borderRadius: ASTRA_APP.radiusCard,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    shadowColor: ASTRA_APP.brand,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  primaryButtonText: {
    color: ASTRA_APP.textOnBrand,
    fontSize: 14,
    fontWeight: 'bold',
  },
  biometricButton: {
    backgroundColor: ASTRA_APP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_APP.border,
    borderRadius: ASTRA_APP.radiusCard,
    paddingVertical: 12,
    alignItems: 'center',
  },
  biometricButtonText: {
    color: ASTRA_APP.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  footerText: {
    color: ASTRA_APP.textMuted,
    fontSize: 12,
  },
  registerLink: {
    color: ASTRA_APP.brandText,
    fontSize: 12,
    fontWeight: 'bold',
  },
});
