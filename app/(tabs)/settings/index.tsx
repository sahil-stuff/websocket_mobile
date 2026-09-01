import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Switch, ScrollView, Alert, Platform, StatusBar } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { logout } from '../../../src/features/auth/authSlice';
import { RootState } from '../../../src/store';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';
import { 
  ChangePasswordModal, 
  DeleteAccountModal, 
  EmailUpdateModal, 
  TwoFactorModal, 
  BlockedUsersModal 
} from '../../../src/components/settings/SettingsModals';

export default function SettingsScreen() {
  const dispatch = useDispatch();
  const router = useRouter();
  const { user } = useSelector((state: RootState) => state.auth);

  // Backend settings state
  const [darkMode, setDarkMode] = useState(user?.theme === 'dark');
  const [pushNotifications, setPushNotifications] = useState(user?.notificationSettings?.push ?? true);
  const [emailAlerts, setEmailAlerts] = useState(user?.notificationSettings?.email ?? false);
  const [privateAccount, setPrivateAccount] = useState(user?.privacySettings?.profileVisibility === 'private');
  const [readReceipts, setReadReceipts] = useState(user?.privacySettings?.showMessagePreview ?? true);

  // Modal Visibility State
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [show2FAModal, setShow2FAModal] = useState(false);
  const [showBlockedModal, setShowBlockedModal] = useState(false);
  
  React.useEffect(() => {
    // Sync with backend on mount
    axiosClient.get(ENDPOINTS.USERS.PROFILE('me')).then(res => {
      const u = res.data?.data?.user || res.data?.user;
      if (u) {
        setDarkMode(u.theme === 'dark');
        setPushNotifications(u.notificationSettings?.push ?? true);
        setEmailAlerts(u.notificationSettings?.email ?? false);
        setPrivateAccount(u.privacySettings?.profileVisibility === 'private');
        setReadReceipts(u.privacySettings?.showMessagePreview ?? true);
      }
    }).catch(err => console.log('Failed to fetch settings', err));
  }, []);

  const updateSetting = async (key: string, category: string, value: any, setter: any) => {
    setter(value); // Optimistic UI
    try {
      const payload: any = {};
      if (category === 'notifications') {
        payload.notificationSettings = { [key]: value };
      } else if (category === 'privacy') {
        payload.privacySettings = { [key]: value };
      } else if (category === 'preferences') {
        payload.preferences = { [key]: value };
      } else if (category === 'theme') {
        // Assume theme is a top-level field or handled via preferences
        payload.preferences = { theme: value ? 'dark' : 'light' };
      }
      await axiosClient.patch(ENDPOINTS.USERS.SETTINGS, payload);
    } catch (e) {
      setter(!value); // Revert on failure
      console.log('Update setting failed', e);
    }
  };

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { 
        text: 'Sign Out', 
        style: 'destructive',
        onPress: () => dispatch(logout())
      }
    ]);
  };

  const SectionHeader = ({ title }: { title: string }) => (
    <Text style={{ color: '#64748b', fontSize: 13, fontWeight: 'bold', textTransform: 'uppercase', marginBottom: 10, marginTop: 24, paddingHorizontal: 16 }}>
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
        borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)'
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flex: 1 }}>
        <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: isDestructive ? 'rgba(239,68,68,0.1)' : 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' }}>
          <MaterialIcons name={icon} size={20} color={isDestructive ? '#ef4444' : '#cbd5e1'} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: isDestructive ? '#ef4444' : '#e2e8f0', fontSize: 15, fontWeight: '500' }}>{title}</Text>
          {subtitle && <Text style={{ color: '#64748b', fontSize: 12, marginTop: 2 }}>{subtitle}</Text>}
        </View>
      </View>
      
      {onToggle !== undefined ? (
        <Switch 
          value={value} 
          onValueChange={onToggle}
          trackColor={{ false: '#334155', true: '#0d59f2' }}
          thumbColor="#ffffff"
        />
      ) : (
        <MaterialIcons name="chevron-right" size={20} color="#64748b" />
      )}
    </TouchableOpacity>
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#090d16' }}>
      {/* Header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 12 : 50, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' }}>
        <TouchableOpacity onPress={() => router.back()} style={{ padding: 8, marginLeft: -8 }}>
          <MaterialIcons name="arrow-back" size={24} color="#cbd5e1" />
        </TouchableOpacity>
        <Text style={{ fontSize: 20, fontWeight: 'bold', color: '#ffffff', marginLeft: 8 }}>Settings</Text>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
        
        {/* Profile Card Summary */}
        <View style={{ margin: 16, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 20, backgroundColor: 'rgba(255, 255, 255, 0.03)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.05)' }}>
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: '#3b82f6', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 20 }}>
              {user?.name ? user.name.substring(0, 2).toUpperCase() : 'U'}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 18 }}>{user?.name || 'User'}</Text>
            <Text style={{ color: '#94a3b8', fontSize: 13, marginTop: 2 }}>@{user?.handle || 'unknown'}</Text>
          </View>
          <TouchableOpacity 
            style={{ backgroundColor: 'rgba(59,130,246,0.15)', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 }}
            onPress={() => router.push('/(tabs)/profile/me' as any)}
          >
            <Text style={{ color: '#3b82f6', fontWeight: 'bold', fontSize: 12 }}>Edit</Text>
          </TouchableOpacity>
        </View>

        <View style={{ backgroundColor: 'rgba(255,255,255,0.02)', borderRadius: 24, marginHorizontal: 16, overflow: 'hidden' }}>
          
          <SectionHeader title="Account" />
          <SettingRow icon="email" title="Email Address" subtitle={user?.email || 'Not set'} onPress={() => setShowEmailModal(true)} />
          <SettingRow icon="lock" title="Change Password" subtitle="Last updated 3 months ago" onPress={() => setShowPasswordModal(true)} />
          <SettingRow icon="security" title="Two-Factor Authentication" subtitle="Off" onPress={() => setShow2FAModal(true)} />

          <SectionHeader title="Notifications" />
          <SettingRow icon="notifications-active" title="Push Notifications" subtitle="Messages, mentions, alerts" value={pushNotifications} onToggle={(v: boolean) => updateSetting('push', 'notifications', v, setPushNotifications)} />
          <SettingRow icon="mark-email-unread" title="Email Alerts" subtitle="Weekly digests, unread messages" value={emailAlerts} onToggle={(v: boolean) => updateSetting('email', 'notifications', v, setEmailAlerts)} />

          <SectionHeader title="Privacy & Safety" />
          <SettingRow icon="visibility-off" title="Private Account" subtitle="Only approved followers can see posts" value={privateAccount} onToggle={(v: boolean) => updateSetting('profileVisibility', 'privacy', v ? 'private' : 'public', setPrivateAccount)} />
          <SettingRow icon="done-all" title="Read Receipts" subtitle="Let others know you read their message" value={readReceipts} onToggle={(v: boolean) => updateSetting('showMessagePreview', 'privacy', v, setReadReceipts)} />
          <SettingRow icon="block" title="Blocked Users" subtitle="Manage blocked accounts" onPress={() => setShowBlockedModal(true)} />

          <SectionHeader title="Appearance" />
          <SettingRow icon="dark-mode" title="Dark Mode" value={darkMode} onToggle={(v: boolean) => updateSetting('theme', 'theme', v, setDarkMode)} />

          <SectionHeader title="Danger Zone" />
          <SettingRow icon="logout" title="Sign Out" isDestructive={true} onPress={handleLogout} />
          <SettingRow icon="delete-forever" title="Delete Account" isDestructive={true} onPress={() => setShowDeleteModal(true)} />
          
          <View style={{ height: 16 }} />
        </View>

        <Text style={{ textAlign: 'center', color: '#475569', fontSize: 12, marginTop: 24 }}>App Version 1.0.0 (Build 42)</Text>
      </ScrollView>

      {/* Render Modals */}
      <ChangePasswordModal visible={showPasswordModal} onClose={() => setShowPasswordModal(false)} />
      <DeleteAccountModal visible={showDeleteModal} onClose={() => setShowDeleteModal(false)} />
      <EmailUpdateModal visible={showEmailModal} onClose={() => setShowEmailModal(false)} />
      <TwoFactorModal visible={show2FAModal} onClose={() => setShow2FAModal(false)} />
      <BlockedUsersModal visible={showBlockedModal} onClose={() => setShowBlockedModal(false)} />
    </View>
  );
}
