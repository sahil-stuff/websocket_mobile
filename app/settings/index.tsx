import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Switch, ScrollView, Platform, StatusBar } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { logout, updateUser } from '../../src/features/auth/authSlice';
import { RootState } from '../../src/store';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { axiosClient, performCoordinatedLogout } from '../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../src/core/api/endpoints';
import { useAlert } from '../../src/context/AlertContext';
import { 
  ChangePasswordModal, 
  DeleteAccountModal, 
  EmailUpdateModal, 
  BlockedUsersModal,
  MessagePreviewModal
} from '../../src/components/settings/SettingsModals';
import { TwoFactorModal } from '../../src/components/settings/TwoFactorModal';
import AboutModal from '../../src/components/settings/AboutModal';
import { StorageBackupModal } from '../../src/components/settings/StorageBackupModal';

import { getSecureItem, setSecureItem, removeSecureItem } from '../../src/core/storage/secureStore';
import { useToast } from '../../src/context/ToastContext';

export default function SettingsScreen() {
  const dispatch = useDispatch();
  const router = useRouter();
  const { user } = useSelector((state: RootState) => state.auth);
  const { showConfirm } = useAlert();
  const { showError, showSuccess } = useToast();

  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricAutoLockMs, setBiometricAutoLockMs] = useState<'0' | '60000' | '300000'>('0');

  // Backend settings state
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(user?.twoFactorAuth?.enabled ?? false);
  const [darkMode, setDarkMode] = useState(user?.theme === 'dark');
  const [pushNotifications, setPushNotifications] = useState(user?.notificationSettings?.push ?? true);
  const [emailAlerts, setEmailAlerts] = useState(user?.notificationSettings?.email ?? false);
  const [privateAccount, setPrivateAccount] = useState(user?.privacySettings?.profileVisibility === 'private');
  const [showOnlineStatus, setShowOnlineStatus] = useState(user?.privacySettings?.showOnlineStatus ?? true);
  const [clickableLinks, setClickableLinks] = useState(user?.privacySettings?.clickableLinks ?? true);
  const [readReceipts, setReadReceipts] = useState(user?.privacySettings?.showMessagePreview ?? true);
  const [messageTypePreview, setMessageTypePreview] = useState(user?.privacySettings?.showMessageTypePreview ?? true);
  const [previewMode, setPreviewMode] = useState<'full' | 'generic' | 'type_only'>(
    user?.privacySettings?.messagePreviewMode ||
    (user?.privacySettings?.showMessagePreview === false
      ? (user?.privacySettings?.showMessageTypePreview !== false ? 'type_only' : 'generic')
      : 'full')
  );

  // Modal Visibility State
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [show2FAModal, setShow2FAModal] = useState(false);
  const [showBlockedModal, setShowBlockedModal] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showStorageModal, setShowStorageModal] = useState(false);

  // Dynamic Theme Colors
  const bg = darkMode ? '#090d16' : '#f8fafc';
  const cardBg = darkMode ? 'rgba(255, 255, 255, 0.03)' : '#ffffff';
  const cardBorder = darkMode ? 'rgba(255, 255, 255, 0.05)' : '#e2e8f0';
  const sectionCardBg = darkMode ? 'rgba(255, 255, 255, 0.02)' : '#ffffff';
  const textPrimary = darkMode ? '#ffffff' : '#0f172a';
  const textSecondary = darkMode ? '#94a3b8' : '#475569';
  const textMuted = darkMode ? '#64748b' : '#94a3b8';
  const rowBorder = darkMode ? 'rgba(255, 255, 255, 0.04)' : '#f1f5f9';
  const iconBg = darkMode ? 'rgba(255,255,255,0.06)' : '#f1f5f9';
  const iconColor = darkMode ? '#cbd5e1' : '#475569';
  
  React.useEffect(() => {
    // Sync with backend on mount via ENDPOINTS.AUTH.ME (prevents 404 on /users/me)
    axiosClient.get(ENDPOINTS.AUTH.ME).then(res => {
      const u = res.data?.data?.user || res.data?.user || res.data;
      if (u) {
        const isDark = u.theme === 'dark' || u.preferences?.theme === 'dark';
        setDarkMode(isDark);
        setPushNotifications(u.notificationSettings?.push ?? true);
        setEmailAlerts(u.notificationSettings?.email ?? false);
        setPrivateAccount(u.privacySettings?.profileVisibility === 'private');
        setShowOnlineStatus(u.privacySettings?.showOnlineStatus ?? true);
        setClickableLinks(u.privacySettings?.clickableLinks ?? true);
        setReadReceipts(u.privacySettings?.showMessagePreview ?? true);
        setMessageTypePreview(u.privacySettings?.showMessageTypePreview ?? true);
        
        const m = u.privacySettings?.messagePreviewMode ||
          (u.privacySettings?.showMessagePreview === false
            ? (u.privacySettings?.showMessageTypePreview !== false ? 'type_only' : 'generic')
            : 'full');
        setPreviewMode(m);
        dispatch(updateUser(u));
      }
    }).catch(err => console.log('Failed to fetch settings', err));

    getSecureItem('biometricEnabled')
      .then((val) => {
        setBiometricEnabled(val === 'true');
      })
      .catch(() => {});

    getSecureItem('biometricAutoLockMs')
      .then((val) => {
        if (val === '0' || val === '60000' || val === '300000') {
          setBiometricAutoLockMs(val);
        }
      })
      .catch(() => {});
  }, []);

  const handleToggleBiometric = async (enable: boolean) => {
    if (!enable) {
      await removeSecureItem('biometricEnabled');
      await removeSecureItem('biometricRefreshToken');
      setBiometricEnabled(false);
      showSuccess('App Lock disabled.');
      return;
    }

    let LocalAuth: any = null;
    try {
      LocalAuth = require('expo-local-authentication');
    } catch {
      LocalAuth = null;
    }

    if (!LocalAuth) {
      showError('Biometric authentication is not available on this build.');
      return;
    }

    try {
      const hasHardware = await LocalAuth.hasHardwareAsync();
      const isEnrolled = hasHardware ? await LocalAuth.isEnrolledAsync() : false;
      if (!hasHardware || !isEnrolled) {
        showError('No biometrics enrolled on this device.');
        return;
      }

      const result = await LocalAuth.authenticateAsync({
        promptMessage: 'Enable App Lock',
      });

      if (!result?.success) {
        return;
      }

      const currentRefreshToken = await getSecureItem('refreshToken');
      await setSecureItem('biometricEnabled', 'true');
      await setSecureItem('biometricAutoLockMs', biometricAutoLockMs);
      if (currentRefreshToken) {
        await setSecureItem('biometricRefreshToken', currentRefreshToken);
      }
      setBiometricEnabled(true);
      showSuccess('App Lock enabled.');
    } catch (err) {
      console.warn('[Settings] Biometric toggle error:', err);
      showError('Failed to enable App Lock.');
    }
  };

  const handleSelectAutoLockMs = async (value: '0' | '60000' | '300000') => {
    setBiometricAutoLockMs(value);
    try {
      await setSecureItem('biometricAutoLockMs', value);
    } catch (err) {
      console.warn('[Settings] Failed to persist biometricAutoLockMs:', err);
    }
  };

  const handleSelectPreviewMode = (mode: 'full' | 'generic' | 'type_only') => {
    setPreviewMode(mode);
    const showMessagePreview = mode === 'full';
    const showMessageTypePreview = mode === 'type_only';

    setReadReceipts(showMessagePreview);
    setMessageTypePreview(showMessageTypePreview);

    updateSetting('messagePreviewMode', 'privacy', mode, () => {});
    updateSetting('showMessagePreview', 'privacy', showMessagePreview, () => {});
    updateSetting('showMessageTypePreview', 'privacy', showMessageTypePreview, () => {});
  };

  const updateSetting = async (key: string, category: string, value: any, setter: any) => {
    setter(value); // Optimistic UI
    
    // Dispatch optimistic Redux update
    if (category === 'privacy') {
      dispatch(updateUser({ privacySettings: { [key]: value } as any }));
    } else if (category === 'notifications') {
      dispatch(updateUser({ notificationSettings: { [key]: value } as any }));
    } else if (category === 'theme') {
      dispatch(updateUser({ theme: value ? 'dark' : 'light' }));
    }

    try {
      const payload: any = {};
      if (category === 'notifications') {
        payload.notificationSettings = { [key]: value };
      } else if (category === 'privacy') {
        payload.privacySettings = { [key]: value };
      } else if (category === 'preferences') {
        payload.preferences = { [key]: value };
      } else if (category === 'theme') {
        payload.preferences = { theme: value ? 'dark' : 'light' };
        payload.theme = value ? 'dark' : 'light';
      }
      const res = await axiosClient.patch(ENDPOINTS.USERS.SETTINGS, payload);
      const updatedUser = res.data?.data?.user || res.data?.user;
      if (updatedUser) {
        dispatch(updateUser(updatedUser));
      }
    } catch (e) {
      setter(!value); // Revert on failure
      console.log('Update setting failed', e);
    }
  };

  const handleLogout = () => {
    showConfirm({
      title: 'Sign Out',
      message: 'Are you sure you want to sign out?',
      confirmText: 'Sign Out',
      cancelText: 'Cancel',
      isDestructive: true,
      onConfirm: async () => {
        await performCoordinatedLogout(() => dispatch(logout()));
        router.replace('/(auth)/login' as any);
      }
    });
  };

  const SectionHeader = ({ title }: { title: string }) => (
    <Text style={{ color: textMuted, fontSize: 13, fontWeight: 'bold', textTransform: 'uppercase', marginBottom: 10, marginTop: 24, paddingHorizontal: 16 }}>
      {title}
    </Text>
  );

  const SettingRow = ({ icon, title, subtitle, value, onToggle, onPress, isDestructive = false }: any) => (
    <TouchableOpacity 
      disabled={!onPress && onToggle === undefined}
      onPress={onPress || (() => onToggle && onToggle(!value))}
      style={{
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        paddingVertical: 14, paddingHorizontal: 16,
        borderBottomWidth: 1, borderBottomColor: rowBorder
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flex: 1 }}>
        <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: isDestructive ? 'rgba(239,68,68,0.1)' : iconBg, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialIcons name={icon} size={20} color={isDestructive ? '#ef4444' : iconColor} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: isDestructive ? '#ef4444' : textPrimary, fontSize: 15, fontWeight: '500' }}>{title}</Text>
          {subtitle && <Text style={{ color: textSecondary, fontSize: 12, marginTop: 2 }}>{subtitle}</Text>}
        </View>
      </View>
      
      {onToggle !== undefined ? (
        <Switch 
          value={value} 
          onValueChange={onToggle}
          trackColor={{ false: '#cbd5e1', true: '#3b82f6' }}
          thumbColor="#ffffff"
        />
      ) : (
        <MaterialIcons name="chevron-right" size={20} color={textMuted} />
      )}
    </TouchableOpacity>
  );

  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      <StatusBar barStyle={darkMode ? "light-content" : "dark-content"} />

      {/* Header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 12 : 50, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: rowBorder }}>
        <TouchableOpacity onPress={() => router.back()} style={{ padding: 8, marginLeft: -8 }}>
          <MaterialIcons name="arrow-back" size={24} color={textPrimary} />
        </TouchableOpacity>
        <Text style={{ fontSize: 20, fontWeight: 'bold', color: textPrimary, marginLeft: 8 }}>Settings</Text>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
        
        {/* Profile Card Summary */}
        <View style={{ margin: 16, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 20, backgroundColor: cardBg, borderWidth: 1, borderColor: cardBorder }}>
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: '#3b82f6', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 20 }}>
              {user?.name ? user.name.substring(0, 2).toUpperCase() : 'U'}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: textPrimary, fontWeight: 'bold', fontSize: 18 }}>{user?.name || 'User'}</Text>
            <Text style={{ color: textSecondary, fontSize: 13, marginTop: 2 }}>@{user?.handle || 'unknown'}</Text>
          </View>
          <TouchableOpacity 
            style={{ backgroundColor: 'rgba(59,130,246,0.15)', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 }}
            onPress={() => router.push('/(tabs)/profile/me' as any)}
          >
            <Text style={{ color: '#3b82f6', fontWeight: 'bold', fontSize: 12 }}>Edit</Text>
          </TouchableOpacity>
        </View>

        <View style={{ backgroundColor: sectionCardBg, borderRadius: 24, marginHorizontal: 16, overflow: 'hidden', borderWidth: 1, borderColor: cardBorder }}>
          
          <SectionHeader title="Account" />
          <SettingRow icon="email" title="Email Address" subtitle={user?.email || 'Not set'} onPress={() => setShowEmailModal(true)} />
          <SettingRow icon="lock" title="Change Password" subtitle="Last updated 3 months ago" onPress={() => setShowPasswordModal(true)} />
          <SettingRow 
            icon="security" 
            title="Two-Factor Authentication" 
            subtitle={twoFactorEnabled ? 'Active (Authenticator App)' : 'Off'} 
            onPress={() => setShow2FAModal(true)} 
          />
          <SettingRow
            icon="fingerprint"
            title="App Lock (Fingerprint)"
            subtitle="Require fingerprint to unlock app"
            value={biometricEnabled}
            onToggle={handleToggleBiometric}
          />
          {biometricEnabled && (
            <View style={{ paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: rowBorder }}>
              <Text style={{ color: textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 8 }}>
                Auto-lock timeout
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {[
                  { label: 'Immediately', value: '0' as const },
                  { label: '1 minute', value: '60000' as const },
                  { label: '5 minutes', value: '300000' as const },
                ].map((opt) => {
                  const selected = biometricAutoLockMs === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      onPress={() => handleSelectAutoLockMs(opt.value)}
                      style={{
                        flex: 1,
                        paddingVertical: 8,
                        paddingHorizontal: 10,
                        borderRadius: 10,
                        alignItems: 'center',
                        backgroundColor: selected ? 'rgba(59,130,246,0.16)' : iconBg,
                        borderWidth: 1,
                        borderColor: selected ? '#3b82f6' : 'transparent',
                      }}
                    >
                      <Text style={{ color: selected ? '#3b82f6' : textSecondary, fontSize: 12, fontWeight: selected ? '700' : '500' }}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          <SectionHeader title="Notifications" />
          <SettingRow icon="notifications-active" title="Push Notifications" subtitle="Messages, mentions, alerts" value={pushNotifications} onToggle={(v: boolean) => updateSetting('push', 'notifications', v, setPushNotifications)} />
          <SettingRow icon="mark-email-unread" title="Email Alerts" subtitle="Weekly digests, unread messages" value={emailAlerts} onToggle={(v: boolean) => updateSetting('email', 'notifications', v, setEmailAlerts)} />

          <SectionHeader title="Privacy & Safety" />
          <SettingRow icon="visibility-off" title="Private Account" subtitle="Only approved followers can see posts" value={privateAccount} onToggle={(v: boolean) => updateSetting('profileVisibility', 'privacy', v ? 'private' : 'public', setPrivateAccount)} />
          <SettingRow icon="radio-button-checked" title="Show Online Status" subtitle="Appear in Active / Online Users list" value={showOnlineStatus} onToggle={(v: boolean) => updateSetting('showOnlineStatus', 'privacy', v, setShowOnlineStatus)} />
          <SettingRow icon="link" title="Clickable Chat Links" subtitle="Allow opening URLs directly from chat messages" value={clickableLinks} onToggle={(v: boolean) => updateSetting('clickableLinks', 'privacy', v, setClickableLinks)} />
          <SettingRow 
            icon="preview" 
            title="Message Preview Mode" 
            subtitle={
              previewMode === 'full' 
                ? 'Option 1: Full Content (Show actual message)' 
                : previewMode === 'generic' 
                ? 'Option 2: Hardcoded Text ("Message")' 
                : 'Option 3: Message Type (Text, Photo, Voice, Document)'
            } 
            onPress={() => setShowPreviewModal(true)} 
          />
          <SettingRow icon="block" title="Blocked Users" subtitle="Manage blocked accounts" onPress={() => setShowBlockedModal(true)} />

          <SectionHeader title="Storage & Cloud Backup" />
          <SettingRow 
            icon="cloud-upload" 
            title="Storage & Cloud Backup" 
            subtitle="Google Drive, Auto-backup, Local Cache" 
            onPress={() => setShowStorageModal(true)} 
          />

          <SectionHeader title="Appearance" />
          <SettingRow icon="dark-mode" title="Dark Mode" value={darkMode} onToggle={(v: boolean) => updateSetting('theme', 'theme', v, setDarkMode)} />

          <SectionHeader title="Information" />
          <SettingRow icon="info" title="About WebSocket SuperApp" subtitle="Version, features, stack & legal info" onPress={() => router.push('/settings/about' as any)} />

          <SectionHeader title="Danger Zone" />
          <SettingRow icon="logout" title="Sign Out" isDestructive={true} onPress={handleLogout} />
          <SettingRow icon="delete-forever" title="Delete Account" isDestructive={true} onPress={() => setShowDeleteModal(true)} />
          
          <View style={{ height: 16 }} />
        </View>

        <Text style={{ textAlign: 'center', color: textMuted, fontSize: 12, marginTop: 24 }}>App Version 1.2.0 (Build 42)</Text>
      </ScrollView>

      {/* Render Modals */}
      <StorageBackupModal 
        visible={showStorageModal} 
        onClose={() => setShowStorageModal(false)} 
        darkMode={darkMode}
      />
      <MessagePreviewModal 
        visible={showPreviewModal} 
        onClose={() => setShowPreviewModal(false)} 
        currentMode={previewMode} 
        onSelectMode={handleSelectPreviewMode} 
      />
      <ChangePasswordModal visible={showPasswordModal} onClose={() => setShowPasswordModal(false)} />
      <DeleteAccountModal visible={showDeleteModal} onClose={() => setShowDeleteModal(false)} />
      <EmailUpdateModal visible={showEmailModal} onClose={() => setShowEmailModal(false)} />
      <TwoFactorModal 
        visible={show2FAModal} 
        onClose={() => setShow2FAModal(false)} 
        isEnabled={twoFactorEnabled}
        onSuccess={() => {
          const nextState = !twoFactorEnabled;
          setTwoFactorEnabled(nextState);
          dispatch(updateUser({ twoFactorAuth: { enabled: nextState } } as any));
        }}
      />
      <BlockedUsersModal visible={showBlockedModal} onClose={() => setShowBlockedModal(false)} />
      <AboutModal visible={showAboutModal} onClose={() => setShowAboutModal(false)} />
    </View>
  );
}
