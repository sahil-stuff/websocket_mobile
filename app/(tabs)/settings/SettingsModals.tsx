// Re-export only — actual components live in src/components/settings/SettingsModals.tsx
// This file keeps a default export so expo-router treats it as a valid (redirect) route.
export { ChangePasswordModal, DeleteAccountModal, EmailUpdateModal, TwoFactorModal, BlockedUsersModal } from '../../../src/components/settings/SettingsModals';
import { Redirect } from 'expo-router';
export default function SettingsModalsRoute() {
  return <Redirect href={'/(tabs)/settings' as any} />;
}
