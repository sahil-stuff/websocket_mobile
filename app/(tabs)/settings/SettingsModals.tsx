import React, { useState, useEffect } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, FlatList, Image, Alert } from 'react-native';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { MaterialIcons } from '@expo/vector-icons';

// --- ALPHA: Security Modals ---

export const ChangePasswordModal = ({ visible, onClose }: any) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const handleChangePassword = async () => {
    setLoading(true);
    setMessage('');
    try {
      await axiosClient.post('/auth/password/change', { currentPassword, newPassword });
      setMessage('Password changed successfully.');
      setTimeout(onClose, 1500);
    } catch (error: any) {
      setMessage(error.response?.data?.message || 'Error changing password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.glassContainer}>
          <Text style={styles.title}>Change Password</Text>
          <TextInput 
            style={styles.input} 
            placeholder="Current Password" 
            placeholderTextColor="#64748b"
            secureTextEntry 
            value={currentPassword}
            onChangeText={setCurrentPassword} 
          />
          <TextInput 
            style={styles.input} 
            placeholder="New Password" 
            placeholderTextColor="#64748b"
            secureTextEntry 
            value={newPassword}
            onChangeText={setNewPassword} 
          />
          {message ? <Text style={styles.message}>{message}</Text> : null}
          <View style={styles.buttonRow}>
            <TouchableOpacity style={styles.button} onPress={onClose} disabled={loading}>
              <Text style={styles.buttonText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.button, styles.primaryButton]} onPress={handleChangePassword} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Save</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

export const DeleteAccountModal = ({ visible, onClose }: any) => {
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
      setMessage('Account deleted successfully.');
      setTimeout(onClose, 1500);
    } catch (error: any) {
      setMessage(error.response?.data?.message || 'Error deleting account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.glassContainer}>
          <Text style={styles.title}>Delete Account</Text>
          <Text style={styles.warning}>This action cannot be undone.</Text>
          <TextInput 
            style={styles.input} 
            placeholder="Password" 
            placeholderTextColor="#64748b"
            secureTextEntry 
            value={password}
            onChangeText={setPassword} 
          />
          <TextInput 
            style={styles.input} 
            placeholder="Type 'DELETE' to confirm" 
            placeholderTextColor="#64748b"
            value={confirmation}
            onChangeText={setConfirmation} 
          />
          {message ? <Text style={styles.message}>{message}</Text> : null}
          <View style={styles.buttonRow}>
            <TouchableOpacity style={styles.button} onPress={onClose} disabled={loading}>
              <Text style={styles.buttonText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.button, styles.dangerButton]} onPress={handleDeleteAccount} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Delete</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

// --- BETA: Email & 2FA Modals (Styled for Dark Mode) ---

export const EmailUpdateModal = ({ visible, onClose }: any) => {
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

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.glassContainer}>
          <Text style={styles.title}>Update Email</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter new email"
            placeholderTextColor="#64748b"
            value={newEmail}
            onChangeText={setNewEmail}
            keyboardType="email-address"
            autoCapitalize="none"
          />
          {message ? <Text style={styles.message}>{message}</Text> : null}
          <View style={styles.buttonRow}>
            <TouchableOpacity style={styles.button} onPress={onClose}>
              <Text style={styles.buttonText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.button, styles.primaryButton]} onPress={handleUpdate} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Update</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

export const TwoFactorModal = ({ visible, onClose }: any) => {
  const [secret, setSecret] = useState('');
  const [loading, setLoading] = useState(false);

  const handleEnable = async () => {
    setLoading(true);
    try {
      const res = await axiosClient.post('/auth/2fa/enable');
      setSecret(res.data.secret);
    } catch (err) {
      Alert.alert('Error', 'Failed to generate 2FA');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.glassContainer}>
          <Text style={styles.title}>Enable 2FA</Text>
          <Text style={styles.subtitle}>Secure your account with two-factor authentication.</Text>
          
          {secret ? (
            <View style={{ backgroundColor: 'rgba(0,0,0,0.3)', padding: 16, borderRadius: 8, marginBottom: 16 }}>
              <Text style={{ color: '#fff', textAlign: 'center', fontSize: 18, letterSpacing: 2 }}>{secret}</Text>
            </View>
          ) : null}

          <View style={styles.buttonRow}>
            <TouchableOpacity style={styles.button} onPress={onClose}>
              <Text style={styles.buttonText}>Close</Text>
            </TouchableOpacity>
            {!secret && (
              <TouchableOpacity style={[styles.button, styles.primaryButton]} onPress={handleEnable} disabled={loading}>
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Generate</Text>}
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
};

// --- GAMMA: Blocked Users Modal (Styled for Dark Mode) ---

export const BlockedUsersModal = ({ visible, onClose }: any) => {
  const [blockedUsers, setBlockedUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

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
    } catch (error) {
      Alert.alert('Error', 'Failed to unblock user');
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.fullContainer}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Blocked Users</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeButton}>
            <Text style={styles.closeButtonText}>Done</Text>
          </TouchableOpacity>
        </View>
        
        {loading ? (
          <View style={styles.centerContent}>
            <ActivityIndicator size="large" color="#3b82f6" />
          </View>
        ) : blockedUsers.length === 0 ? (
          <View style={styles.centerContent}>
            <MaterialIcons name="block" size={48} color="#334155" />
            <Text style={styles.emptyText}>You haven't blocked anyone.</Text>
          </View>
        ) : (
          <FlatList
            data={blockedUsers}
            keyExtractor={item => item._id}
            contentContainerStyle={{ padding: 16 }}
            renderItem={({ item }) => (
              <View style={styles.userRow}>
                <Image 
                  source={{ uri: item.avatar || 'https://via.placeholder.com/50' }} 
                  style={styles.avatar} 
                />
                <View style={styles.userInfo}>
                  <Text style={styles.userName}>{item.name}</Text>
                  <Text style={styles.userHandle}>@{item.handle}</Text>
                </View>
                <TouchableOpacity style={styles.unblockButton} onPress={() => handleUnblock(item._id)}>
                  <Text style={styles.unblockButtonText}>Unblock</Text>
                </TouchableOpacity>
              </View>
            )}
          />
        )}
      </View>
    </Modal>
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
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    color: '#fff',
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  message: {
    color: '#facc15',
    marginBottom: 16,
    textAlign: 'center',
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  button: {
    flex: 1,
    padding: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    marginHorizontal: 5,
  },
  primaryButton: {
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    borderColor: '#3b82f6',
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
