import React, { useState } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, Image, TouchableWithoutFeedback, Dimensions } from 'react-native';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSelector } from 'react-redux';
import { SOCKET_SERVER_URL } from '../../core/api/endpoints';
import { getMediaUrl } from '../../utils/mediaUtils';
import { RootState } from '../../store';
import { useUserProfileNavigation } from '../../hooks/useUserProfileNavigation';

interface ChatProfilePanelProps {
  visible: boolean;
  onClose: () => void;
  user: any;
  chatId: string;
}

const { width, height } = Dimensions.get('window');

const EMPTY_ARRAY: any[] = [];

export default function ChatProfilePanel({ visible, onClose, user, chatId }: ChatProfilePanelProps) {
  const router = useRouter();
  const { navigateToProfile } = useUserProfileNavigation();
  const [activeTab, setActiveTab] = useState('Media');
  
  const messages = useSelector((state: RootState) => (state.chat as any).messagesByChat?.[chatId] || EMPTY_ARRAY);
  const mediaMessages = messages.filter((m: any) => {
    if (!m) return false;
    return (
      m.type === 'image' ||
      m.type === 'video' ||
      Boolean(m.fileUrl || m.mediaUrl || m.local_media_uri || m.attachments?.[0]?.url)
    );
  });

  if (!user) return null;

  const handleCall = (type: 'audio' | 'video') => {
    onClose();
    router.push(`/call/${chatId}?type=${type}&chatName=${encodeURIComponent(user.name)}&avatarUrl=${encodeURIComponent(user.avatar || '')}` as any);
  };

  const handleProfile = () => {
    onClose();
    setTimeout(() => {
      navigateToProfile(user);
    }, 50);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableWithoutFeedback onPress={onClose}>
          <View style={{ flex: 1 }} />
        </TouchableWithoutFeedback>
        
        <View style={styles.modalContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Contact Info</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Feather name="x" size={24} color="#94a3b8" />
            </TouchableOpacity>
          </View>

          <View style={styles.profileSection}>
            {user.avatar ? (
              <Image 
                source={{ uri: getMediaUrl(user.avatar) }} 
                style={styles.avatar} 
                resizeMode="cover"
              />
            ) : (
              <View style={[styles.avatar, { backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' }]}>
                <Text style={{ color: '#fff', fontSize: 32, fontWeight: 'bold' }}>
                  {user.name ? user.name.substring(0,2).toUpperCase() : 'U'}
                </Text>
              </View>
            )}
            <Text style={styles.name}>{user.name || user.displayName || user.username || (user.handle ? `@${user.handle.replace(/^@+/, '')}` : 'User')}</Text>
            <Text style={styles.username}>@{user.handle || user.username || user.name?.toLowerCase().replace(/\s/g, '_')}</Text>
          </View>

          <View style={styles.actionsRow}>
            <TouchableOpacity style={styles.actionBtn} onPress={() => handleCall('audio')}>
              <MaterialIcons name="local-phone" size={28} color="#22c55e" />
              <Text style={styles.actionText}>Audio</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionBtn} onPress={() => handleCall('video')}>
              <MaterialIcons name="videocam" size={30} color="#3b82f6" />
              <Text style={styles.actionText}>Video</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionBtn} onPress={handleProfile}>
              <MaterialIcons name="person-outline" size={30} color="#d946ef" />
              <Text style={styles.actionText}>Profile</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.tabsRow}>
            {['Media', 'Links', 'Docs'].map(tab => (
              <TouchableOpacity key={tab} style={[styles.tab, activeTab === tab && styles.activeTab]} onPress={() => setActiveTab(tab)}>
                <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>{tab}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.tabContent}>
            {activeTab === 'Media' && (
              <View style={styles.mediaGrid}>
                {mediaMessages.length > 0 ? (
                  mediaMessages.map((msg: any, idx: number) => {
                    const rawUrl = msg.fileUrl || msg.mediaUrl || msg.local_media_uri || msg.attachments?.[0]?.url || (typeof msg.content === 'string' && msg.content.startsWith('http') ? msg.content : '');
                    const resolvedUri = getMediaUrl(rawUrl);
                    return (
                      <Image key={idx} source={{ uri: resolvedUri }} style={styles.mediaItem} resizeMode="cover" />
                    );
                  })
                ) : (
                  <Text style={{ color: '#64748b', fontStyle: 'italic', padding: 20 }}>No media shared yet.</Text>
                )}
              </View>
            )}
          </View>

          <View style={styles.settingsList}>
            <TouchableOpacity style={styles.settingItem}>
              <Feather name="bell-off" size={20} color="#cbd5e1" />
              <Text style={styles.settingText}>Mute notifications</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.settingItem}>
              <Feather name="star" size={20} color="#cbd5e1" />
              <Text style={styles.settingText}>Starred messages</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#0f1524',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    minHeight: height * 0.75,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  title: {
    color: '#f8fafc',
    fontSize: 20,
    fontWeight: 'bold',
  },
  closeBtn: {
    padding: 4,
  },
  profileSection: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  avatar: {
    width: 100,
    height: 100,
    borderRadius: 50,
    marginBottom: 16,
    overflow: 'hidden',
  },
  name: {
    color: '#f8fafc',
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  username: {
    color: '#94a3b8',
    fontSize: 16,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 20,
    paddingBottom: 24,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  actionBtn: {
    alignItems: 'center',
    gap: 8,
  },
  actionText: {
    color: '#cbd5e1',
    fontSize: 13,
  },
  tabsRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 16,
  },
  activeTab: {
    borderBottomWidth: 2,
    borderBottomColor: '#6366f1',
  },
  tabText: {
    color: '#94a3b8',
    fontSize: 14,
    fontWeight: '500',
  },
  activeTabText: {
    color: '#6366f1',
    fontWeight: 'bold',
  },
  tabContent: {
    padding: 16,
    height: 160,
  },
  mediaGrid: {
    flexDirection: 'row',
  },
  mediaItem: {
    width: 100,
    height: 100,
    borderRadius: 12,
  },
  settingsList: {
    paddingTop: 8,
  },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 20,
    gap: 16,
  },
  settingText: {
    color: '#f8fafc',
    fontSize: 16,
  }
});
