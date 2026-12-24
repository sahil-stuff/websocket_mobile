import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, FlatList, Image } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useRouter } from 'expo-router';
import { RootState } from '../../store';
import { logout } from '../../features/auth/authSlice';
import { useTheme } from '../../hooks/useTheme';
import { axiosClient, performCoordinatedLogout } from '../../../src/core/api/axiosClient';
import { removeSecureItem } from '../../../src/core/storage/secureStore';
import { ENDPOINTS } from '../../../src/core/api/endpoints';
import { MaterialIcons } from '@expo/vector-icons';
import ModalWrapper from '../ui/ModalWrapper';
import { useToast } from '../../context/ToastContext';

// --- ALPHA: Security Modals ---

export const ChangePasswordModal = ({ visible, onClose }: any) => {
  const { user } = useSelector((state: RootState) => state.auth);
  const { isDark, colors } = useTheme();
  
  // View mode: 'standard' | 'security_questions'
  const [mode, setMode] = useState<'standard' | 'security_questions'>('standard');
  
  // Standard Form State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);

  // Security Questions Form State
  const [questions, setQuestions] = useState<string[]>([]);
  const [answers, setAnswers] = useState<string[]>([]);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [noQuestionsFound, setNoQuestionsFound] = useState(false);

  useEffect(() => {
    if (visible) {
      setMode('standard');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setMessage('');
      setIsError(false);
      setQuestions([]);
      setAnswers([]);
      setNoQuestionsFound(false);
    }
  }, [visible]);

  // Dynamic Theme Derived Styles
  const dynamicInputStyle = [
    styles.input,
    {
      backgroundColor: colors.inputBg,
      borderColor: colors.inputBorder,
      color: colors.textPrimary,
    }
  ];

  // Helper renderer for password inputs with show/hide eye toggle
  const renderPasswordInput = (
    placeholder: string,
    value: string,
    onChangeText: (text: string) => void,
    showPassword: boolean,
    setShowPassword: (show: boolean) => void
  ) => (
    <View style={{ position: 'relative', marginBottom: 14, justifyContent: 'center' }}>
      <TextInput
        style={[dynamicInputStyle, { marginBottom: 0, paddingRight: 44 }]}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        secureTextEntry={!showPassword}
        value={value}
        onChangeText={onChangeText}
      />
      <TouchableOpacity
        onPress={() => setShowPassword(!showPassword)}
        style={{ position: 'absolute', right: 12, height: '100%', justifyContent: 'center' }}
        activeOpacity={0.7}
      >
        <MaterialIcons
          name={showPassword ? 'visibility' : 'visibility-off'}
          size={20}
          color={colors.textMuted}
        />
      </TouchableOpacity>
    </View>
  );

  // Handle Standard Password Change
  const handleChangePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      setMessage('Please fill in all fields.');
      setIsError(true);
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage('New password and confirm password do not match.');
      setIsError(true);
      return;
    }
    if (newPassword.length < 8) {
      setMessage('New password must be at least 8 characters.');
      setIsError(true);
      return;
    }

    setLoading(true);
    setMessage('');
    setIsError(false);
    try {
      const res = await axiosClient.post(ENDPOINTS.AUTH.CHANGE_PASSWORD, { currentPassword, newPassword });
      setMessage(res.data?.message || 'Password changed successfully.');
      setIsError(false);
      setTimeout(onClose, 1500);
    } catch (error: any) {
      setMessage(error.response?.data?.message || error.response?.data?.error || 'Error changing password.');
      setIsError(true);
    } finally {
      setLoading(false);
    }
  };

  // Handle Clicking "Forgot Password?" href -> Fetch Questions & Switch View
  const handleOpenForgotPassword = async () => {
    setMode('security_questions');
    setMessage('');
    setIsError(false);
    setNewPassword('');
    setConfirmPassword('');
    setQuestionsLoading(true);
    setNoQuestionsFound(false);

    const userEmail = user?.email;
    if (!userEmail) {
      setMessage('User email not found. Please log in again.');
      setIsError(true);
      setQuestionsLoading(false);
      return;
    }

    try {
      const res = await axiosClient.post(ENDPOINTS.AUTH.FORGOT_PASSWORD, { email: userEmail });
      const fetched = res.data?.data?.questions || res.data?.questions || [];
      if (fetched.length === 0) {
        setNoQuestionsFound(true);
      } else {
        setQuestions(fetched);
        setAnswers(new Array(fetched.length).fill(''));
      }
    } catch (error: any) {
      console.log('Error fetching security questions:', error);
      setNoQuestionsFound(true);
    } finally {
      setQuestionsLoading(false);
    }
  };

  // Handle Resetting Password via Security Questions
  const handleResetWithQuestions = async () => {
    if (answers.some(a => !a.trim())) {
      setMessage('Please answer all security questions.');
      setIsError(true);
      return;
    }
    if (!newPassword || !confirmPassword) {
      setMessage('Please enter and confirm your new password.');
      setIsError(true);
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage('New password and confirm password do not match.');
      setIsError(true);
      return;
    }
    if (newPassword.length < 8) {
      setMessage('New password must be at least 8 characters.');
      setIsError(true);
      return;
    }

    setLoading(true);
    setMessage('');
    setIsError(false);
    try {
      const res = await axiosClient.post(ENDPOINTS.AUTH.RESET_PASSWORD_QUESTIONS, {
        email: user?.email,
        answers,
        newPassword
      });
      setMessage(res.data?.message || 'Password reset successfully!');
      setIsError(false);
      setTimeout(onClose, 1500);
    } catch (error: any) {
      setMessage(error.response?.data?.message || error.response?.data?.error || 'Failed to verify security questions.');
      setIsError(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalWrapper 
      visible={visible} 
      title={mode === 'standard' ? "Change Password" : "Verify Security Questions"} 
      onClose={onClose}
    >
      {mode === 'standard' ? (
        <View>
          {renderPasswordInput(
            "Current Password",
            currentPassword,
            setCurrentPassword,
            showCurrentPassword,
            setShowCurrentPassword
          )}
          {renderPasswordInput(
            "New Password (min 8 characters)",
            newPassword,
            setNewPassword,
            showNewPassword,
            setShowNewPassword
          )}
          {renderPasswordInput(
            "Confirm New Password",
            confirmPassword,
            setConfirmPassword,
            showConfirmPassword,
            setShowConfirmPassword
          )}

          {/* Password Match Real-Time UI Confirmation */}
          {confirmPassword.length > 0 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -6, marginBottom: 12, marginLeft: 2 }}>
              <MaterialIcons 
                name={newPassword === confirmPassword ? "check-circle" : "cancel"} 
                size={16} 
                color={newPassword === confirmPassword ? "#10b981" : "#ef4444"} 
              />
              <Text style={{ fontSize: 12, fontWeight: '600', color: newPassword === confirmPassword ? "#10b981" : "#ef4444" }}>
                {newPassword === confirmPassword ? "Passwords match" : "Passwords do not match"}
              </Text>
            </View>
          )}

          {/* Href link: Forgot Password? */}
          <View style={{ alignItems: 'flex-end', marginTop: 2, marginBottom: 16 }}>
            <TouchableOpacity onPress={handleOpenForgotPassword} activeOpacity={0.7}>
              <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '600', textDecorationLine: 'underline' }}>
                Forgot Password?
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View>
          <TouchableOpacity 
            onPress={() => { setMode('standard'); setMessage(''); setIsError(false); }}
            style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14, gap: 4 }}
          >
            <MaterialIcons name="arrow-back" size={18} color={colors.accent} />
            <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '600' }}>Back to Change Password</Text>
          </TouchableOpacity>

          {questionsLoading ? (
            <View style={{ paddingVertical: 24, alignItems: 'center' }}>
              <ActivityIndicator size="large" color={colors.accent} />
              <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: 10 }}>Fetching security questions...</Text>
            </View>
          ) : noQuestionsFound ? (
            <View style={{ paddingVertical: 12, alignItems: 'center' }}>
              <MaterialIcons name="security" size={40} color="#f59e0b" />
              <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '600', marginTop: 8, textAlign: 'center' }}>
                No Security Questions Found
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4, textAlign: 'center' }}>
                You have not set up security questions for this account.
              </Text>
            </View>
          ) : (
            <View>
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 12 }}>
                Answer your security questions below to verify identity and set a new password:
              </Text>
              {questions.map((q, idx) => (
                <View key={idx} style={{ marginBottom: 12 }}>
                  <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600', marginBottom: 4 }}>
                    Q{idx + 1}: {q}
                  </Text>
                  <TextInput 
                    style={dynamicInputStyle} 
                    placeholder="Your Answer" 
                    placeholderTextColor={colors.textMuted}
                    value={answers[idx] || ''}
                    onChangeText={(val) => {
                      const updated = [...answers];
                      updated[idx] = val;
                      setAnswers(updated);
                    }} 
                  />
                </View>
              ))}

              {renderPasswordInput(
                "New Password (min 8 characters)",
                newPassword,
                setNewPassword,
                showNewPassword,
                setShowNewPassword
              )}
              {renderPasswordInput(
                "Confirm New Password",
                confirmPassword,
                setConfirmPassword,
                showConfirmPassword,
                setShowConfirmPassword
              )}

              {/* Password Match Real-Time UI Confirmation */}
              {confirmPassword.length > 0 && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -6, marginBottom: 12, marginLeft: 2 }}>
                  <MaterialIcons 
                    name={newPassword === confirmPassword ? "check-circle" : "cancel"} 
                    size={16} 
                    color={newPassword === confirmPassword ? "#10b981" : "#ef4444"} 
                  />
                  <Text style={{ fontSize: 12, fontWeight: '600', color: newPassword === confirmPassword ? "#10b981" : "#ef4444" }}>
                    {newPassword === confirmPassword ? "Passwords match" : "Passwords do not match"}
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      )}

      {message ? (
        <Text style={[styles.message, { color: isError ? '#ef4444' : '#10b981' }]}>
          {message}
        </Text>
      ) : null}

      <View style={styles.buttonRow}>
        <TouchableOpacity 
          style={[styles.button, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0' }]} 
          onPress={onClose} 
          disabled={loading || questionsLoading}
        >
          <Text style={[styles.buttonText, { color: colors.textPrimary }]}>Cancel</Text>
        </TouchableOpacity>

        {mode === 'standard' ? (
          <TouchableOpacity style={[styles.button, styles.primaryButton]} onPress={handleChangePassword} disabled={loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Save Password</Text>}
          </TouchableOpacity>
        ) : !noQuestionsFound && !questionsLoading ? (
          <TouchableOpacity style={[styles.button, styles.primaryButton]} onPress={handleResetWithQuestions} disabled={loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Verify & Reset</Text>}
          </TouchableOpacity>
        ) : null}
      </View>
    </ModalWrapper>
  );
};

export const DeleteAccountModal = ({ visible, onClose }: any) => {
  const { isDark, colors } = useTheme();
  const dispatch = useDispatch();
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const handleDeleteAccount = async () => {
    if (confirmation !== 'DELETE') {
      setMessage("Please type 'DELETE' to confirm.");
      return;
    }
    setLoading(true);
    setMessage('');
    try {
      await axiosClient.delete('/users/account', { data: { password, confirmation } });
      await removeSecureItem('biometricEnabled');
      await removeSecureItem('biometricRefreshToken');
      // Clear tokens, socket, and Redux state and route to login
      await performCoordinatedLogout(() => dispatch(logout()));
      onClose?.();
      router.replace('/(auth)/login' as any);
    } catch (error: any) {
      setMessage(error.response?.data?.message || 'Error deleting account.');
    } finally {
      setLoading(false);
    }
  };

  const dynamicInputStyle = [
    styles.input,
    {
      backgroundColor: colors.inputBg,
      borderColor: colors.inputBorder,
      color: colors.textPrimary,
    }
  ];

  return (
    <ModalWrapper visible={visible} title="Delete Account" onClose={onClose}>
      <Text style={styles.warning}>This action cannot be undone.</Text>
      <TextInput 
        style={dynamicInputStyle} 
        placeholder="Password" 
        placeholderTextColor={colors.textMuted}
        secureTextEntry 
        value={password}
        onChangeText={setPassword} 
      />
      <TextInput 
        style={dynamicInputStyle} 
        placeholder="Type 'DELETE' to confirm" 
        placeholderTextColor={colors.textMuted}
        value={confirmation}
        onChangeText={setConfirmation} 
      />
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <View style={styles.buttonRow}>
        <TouchableOpacity 
          style={[styles.button, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0' }]} 
          onPress={onClose} 
          disabled={loading}
        >
          <Text style={[styles.buttonText, { color: colors.textPrimary }]}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.button, styles.dangerButton]} onPress={handleDeleteAccount} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Delete</Text>}
        </TouchableOpacity>
      </View>
    </ModalWrapper>
  );
};

// --- BETA: Email & 2FA Modals ---

export const EmailUpdateModal = ({ visible, onClose }: any) => {
  const { isDark, colors } = useTheme();
  const [newEmail, setNewEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const handleUpdate = async () => {
    setLoading(true);
    try {
      await axiosClient.patch('/users/email', { newEmail });
      setMessage('Email updated successfully!');
      setTimeout(onClose, 1500);
    } catch (err: any) {
      setMessage(err.response?.data?.error || 'Failed to update email');
    } finally {
      setLoading(false);
    }
  };

  const dynamicInputStyle = [
    styles.input,
    {
      backgroundColor: colors.inputBg,
      borderColor: colors.inputBorder,
      color: colors.textPrimary,
    }
  ];

  return (
    <ModalWrapper visible={visible} title="Update Email" onClose={onClose}>
      <TextInput
        style={dynamicInputStyle}
        placeholder="Enter new email"
        placeholderTextColor={colors.textMuted}
        value={newEmail}
        onChangeText={setNewEmail}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <View style={styles.buttonRow}>
        <TouchableOpacity 
          style={[styles.button, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0' }]} 
          onPress={onClose}
        >
          <Text style={[styles.buttonText, { color: colors.textPrimary }]}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.button, styles.primaryButton]} onPress={handleUpdate} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Update</Text>}
        </TouchableOpacity>
      </View>
    </ModalWrapper>
  );
};

export const TwoFactorModal = ({ visible, onClose }: any) => {
  const { isDark, colors } = useTheme();
  const [secret, setSecret] = useState('');
  const [loading, setLoading] = useState(false);
  const { showError } = useToast();

  const handleEnable = async () => {
    setLoading(true);
    try {
      const res = await axiosClient.post('/auth/2fa/enable');
      setSecret(res.data.secret);
    } catch (err) {
      showError('Failed to generate 2FA');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalWrapper visible={visible} title="Enable 2FA" onClose={onClose}>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Secure your account with two-factor authentication.</Text>
      
      {secret ? (
        <View style={{ backgroundColor: isDark ? 'rgba(0,0,0,0.4)' : '#f1f5f9', padding: 16, borderRadius: 10, marginBottom: 16, borderWidth: 1, borderColor: colors.cardBorder }}>
          <Text style={{ color: colors.textPrimary, textAlign: 'center', fontSize: 18, fontWeight: 'bold', letterSpacing: 2 }}>{secret}</Text>
        </View>
      ) : null}

      <View style={styles.buttonRow}>
        <TouchableOpacity 
          style={[styles.button, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0' }]} 
          onPress={onClose}
        >
          <Text style={[styles.buttonText, { color: colors.textPrimary }]}>Close</Text>
        </TouchableOpacity>
        {!secret && (
          <TouchableOpacity style={[styles.button, styles.primaryButton]} onPress={handleEnable} disabled={loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Generate</Text>}
          </TouchableOpacity>
        )}
      </View>
    </ModalWrapper>
  );
};

// --- GAMMA: Blocked Users Modal ---

export const BlockedUsersModal = ({ visible, onClose }: any) => {
  const { isDark, colors } = useTheme();
  const [blockedUsers, setBlockedUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { showError, showSuccess } = useToast();

  useEffect(() => {
    if (visible) fetchBlockedUsers();
  }, [visible]);

  const fetchBlockedUsers = async () => {
    setLoading(true);
    try {
      const response = await axiosClient.get('/users/me/blocked');
      if (response.data.success) {
        setBlockedUsers(response.data.data || []);
      }
    } catch (error) {
      console.error('Error fetching blocked users:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleUnblock = async (userId: string) => {
    try {
      await axiosClient.delete(`/users/${userId}/block`);
      setBlockedUsers(prev => prev.filter(user => user._id !== userId));
      showSuccess('User unblocked');
    } catch (error) {
      showError('Failed to unblock user');
    }
  };

  return (
    <ModalWrapper visible={visible} title="Blocked Users" onClose={onClose} maxModalHeight="80%">
      {loading ? (
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : blockedUsers.length === 0 ? (
        <View style={styles.centerContent}>
          <MaterialIcons name="block" size={48} color={colors.textMuted} />
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>You haven't blocked anyone.</Text>
        </View>
      ) : (
        <FlatList
          data={blockedUsers}
          keyExtractor={item => item._id}
          contentContainerStyle={{ padding: 16 }}
          renderItem={({ item }) => (
            <View style={[styles.userRow, { borderBottomColor: colors.rowBorder }]}>
              <Image 
                source={{ uri: item.avatar || `https://api.dicebear.com/9.x/initials/png?seed=${encodeURIComponent(item.name || item.handle || 'User')}` }} 
                style={styles.avatar} 
              />
              <View style={styles.userInfo}>
                <Text style={[styles.userName, { color: colors.textPrimary }]}>{item.name}</Text>
                <Text style={[styles.userHandle, { color: colors.textSecondary }]}>@{item.handle}</Text>
              </View>
              <TouchableOpacity style={styles.unblockButton} onPress={() => handleUnblock(item._id)}>
                <Text style={styles.unblockButtonText}>Unblock</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      )}
    </ModalWrapper>
  );
};

export const MessagePreviewModal = ({ visible, onClose, currentMode, onSelectMode }: any) => {
  const { colors } = useTheme();

  const options = [
    {
      id: 'full',
      title: 'Full Message Content',
      subtitle: 'Shows actual message text & media preview (e.g. "Hey there!", "👍")',
      icon: 'visibility'
    },
    {
      id: 'generic',
      title: 'Hardcoded Text ("Message")',
      subtitle: 'Hides content, shows static generic text "Message" for all chats',
      icon: 'chat-bubble-outline'
    },
    {
      id: 'type_only',
      title: 'Message Type (Text, Photo, Voice, Document)',
      subtitle: 'Hides content, shows media type (Text, 📷 Photo, 🎥 Video, 📄 Document, 👾 GIF)',
      icon: 'category'
    }
  ];

  return (
    <ModalWrapper visible={visible} title="Message Preview Privacy" onClose={onClose}>
      <View style={{ gap: 12 }}>
        {options.map((opt) => {
          const isSelected = currentMode === opt.id;
          return (
            <TouchableOpacity
              key={opt.id}
              onPress={() => {
                onSelectMode(opt.id);
                onClose();
              }}
              activeOpacity={0.7}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                padding: 14,
                borderRadius: 14,
                borderWidth: 1.5,
                borderColor: isSelected ? colors.accent : colors.inputBorder,
                backgroundColor: isSelected ? 'rgba(59,130,246,0.1)' : colors.inputBg,
                gap: 12
              }}
            >
              <MaterialIcons name={opt.icon as any} size={22} color={isSelected ? colors.accent : colors.textMuted} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '600', color: colors.textPrimary }}>{opt.title}</Text>
                <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>{opt.subtitle}</Text>
              </View>
              <MaterialIcons
                name={isSelected ? "radio-button-checked" : "radio-button-unchecked"}
                size={20}
                color={isSelected ? colors.accent : colors.textMuted}
              />
            </TouchableOpacity>
          );
        })}
      </View>
    </ModalWrapper>
  );
};

// --- SHARED STYLES ---

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  glassContainer: {
    width: '85%',
    backgroundColor: '#1e293b',
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  fullContainer: {
    flex: 1,
    backgroundColor: '#090d16',
  },
  title: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '600',
    marginBottom: 10,
    textAlign: 'center',
  },
  subtitle: {
    color: '#94a3b8',
    fontSize: 14,
    marginBottom: 20,
    textAlign: 'center',
  },
  warning: {
    color: '#ef4444',
    fontSize: 14,
    marginBottom: 16,
    textAlign: 'center',
  },
  input: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    color: '#f8fafc',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  message: {
    color: '#facc15',
    marginBottom: 16,
    textAlign: 'center',
    fontSize: 13,
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  button: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    marginHorizontal: 4,
  },
  primaryButton: {
    backgroundColor: '#3b82f6',
    borderColor: '#2563eb',
    borderWidth: 1,
  },
  dangerButton: {
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    borderColor: '#ef4444',
    borderWidth: 1,
  },
  buttonText: {
    color: '#fff',
    fontWeight: '600',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
    paddingTop: 50,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  closeButton: {
    padding: 8,
  },
  closeButtonText: {
    fontSize: 16,
    color: '#3b82f6',
    fontWeight: '600',
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  emptyText: {
    fontSize: 16,
    color: '#64748b',
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#334155',
  },
  userInfo: {
    flex: 1,
    marginLeft: 12,
  },
  userName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#f8fafc',
  },
  userHandle: {
    fontSize: 14,
    color: '#94a3b8',
    marginTop: 2,
  },
  unblockButton: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  unblockButtonText: {
    color: '#ef4444',
    fontWeight: '600',
  },
});
