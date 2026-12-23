import React, { useState } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, Image, TouchableWithoutFeedback, Dimensions, ScrollView, Linking } from 'react-native';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSelector } from 'react-redux';
import { ENDPOINTS, SOCKET_SERVER_URL } from '../../core/api/endpoints';
import { axiosClient } from '../../core/api/axiosClient';
import { getMediaUrl } from '../../utils/mediaUtils';
import { isMessageStarredByUser } from '../../utils/messageHelpers';
import { RootState } from '../../store';
import { useUserProfileNavigation } from '../../hooks/useUserProfileNavigation';
import { useToast } from '../../context/ToastContext';
import { MediaLightboxModal, LightboxMediaItem } from '../ui/MediaLightboxModal';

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
  const { showSuccess, showError } = useToast();
  const [activeTab, setActiveTab] = useState('Media');
  const [isMuted, setIsMuted] = useState(false);
  const [showStarredModal, setShowStarredModal] = useState(false);
  const [starredList, setStarredList] = useState<any[]>([]);
  const [lightboxMedia, setLightboxMedia] = useState<LightboxMediaItem | null>(null);
  const currentUser = useSelector((state: RootState) => state.auth.user);
  const currentUserId = currentUser?._id || currentUser?.id;
  
  const messages = useSelector((state: RootState) => (state.chat as any).messagesByChat?.[chatId] || EMPTY_ARRAY);
  const mediaMessages = messages.filter((m: any) => {
    if (!m) return false;
    return (
      m.type === 'image' ||
      m.type === 'video' ||
      Boolean(m.fileUrl || m.mediaUrl || m.local_media_uri || m.attachments?.[0]?.url)
    );
  });
  const docMessages = messages.filter((m: any) => m && (m.type === 'file' || m.type === 'document' || m.type === 'audio' || m.type === 'video'));
  const linkItems = messages.flatMap((m: any) => {
    const content = typeof m?.content === 'string' ? m.content : '';
    const matches = content.match(/https?:\/\/[^\s]+/gi) || [];
    return matches.map((url: string, idx: number) => ({ id: `${m._id || m.id || idx}-${idx}`, url, createdAt: m.createdAt }));
  });

  const handleToggleMute = async () => {
    try {
      if (isMuted) {
        await axiosClient.delete(`/chats/${chatId}/mute`);
        setIsMuted(false);
        showSuccess('Notifications unmuted');
      } else {
        await axiosClient.post(`/chats/${chatId}/mute`);
        setIsMuted(true);
        showSuccess('Notifications muted');
      }
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Failed to update mute setting');
    }
  };

  const handleOpenStarred = async () => {
    try {
      const res = await axiosClient.get('/messages/starred');
      const allStarred = res.data?.data?.messages || res.data?.messages || res.data?.data || [];
      const filtered = Array.isArray(allStarred)
        ? allStarred.filter((m: any) => !chatId || String(m.chat?._id || m.chat) === String(chatId))
        : [];
      setStarredList(filtered.length > 0 ? filtered : messages.filter((m: any) => isMessageStarredByUser(m?.isStarred, currentUserId)));
    } catch {
      setStarredList(messages.filter((m: any) => isMessageStarredByUser(m?.isStarred, currentUserId)));
    }
    setShowStarredModal(true);
  };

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
                      <TouchableOpacity
                        key={idx}
                        onPress={() => setLightboxMedia({ url: resolvedUri, type: msg.type === 'video' ? 'video' : 'image', authorName: user.name })}
                      >
                        <Image source={{ uri: resolvedUri }} style={styles.mediaItem} resizeMode="cover" />
                      </TouchableOpacity>
                    );
                  })
                ) : (
                  <Text style={{ color: '#64748b', fontStyle: 'italic', padding: 20 }}>No media shared yet.</Text>
                )}
              </View>
            )}
            {activeTab === 'Links' && (
              <ScrollView style={{ maxHeight: 160 }}>
                {linkItems.length > 0 ? (
                  linkItems.map((item: any) => (
                    <TouchableOpacity
                      key={item.id}
                      onPress={() => Linking.openURL(item.url).catch(() => {})}
                      style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.06)' }}
                    >
                      <Text style={{ color: '#38bdf8', fontSize: 13 }} numberOfLines={1}>{item.url}</Text>
                    </TouchableOpacity>
                  ))
                ) : (
                  <Text style={{ color: '#64748b', fontStyle: 'italic', padding: 20 }}>No links shared yet.</Text>
                )}
              </ScrollView>
            )}
            {activeTab === 'Docs' && (
              <ScrollView style={{ maxHeight: 160 }}>
                {docMessages.length > 0 ? (
                  docMessages.map((msg: any, idx: number) => {
                    const rawUrl = msg.fileUrl || msg.mediaUrl || msg.attachments?.[0]?.url || '';
                    return (
                      <TouchableOpacity
                        key={msg._id || idx}
                        onPress={() => setLightboxMedia({ url: getMediaUrl(rawUrl), type: msg.type === 'video' ? 'video' : 'image', authorName: user.name })}
                        style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.06)' }}
                      >
                        <Text style={{ color: '#e2e8f0', fontSize: 13 }} numberOfLines={1}>{msg.content || rawUrl || 'Attachment'}</Text>
                      </TouchableOpacity>
                    );
                  })
                ) : (
                  <Text style={{ color: '#64748b', fontStyle: 'italic', padding: 20 }}>No documents shared yet.</Text>
                )}
              </ScrollView>
            )}
          </View>

          <View style={styles.settingsList}>
            <TouchableOpacity style={styles.settingItem} onPress={handleToggleMute}>
              <Feather name={isMuted ? 'bell' : 'bell-off'} size={20} color={isMuted ? '#38bdf8' : '#cbd5e1'} />
              <Text style={styles.settingText}>{isMuted ? 'Unmute notifications' : 'Mute notifications'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.settingItem} onPress={handleOpenStarred}>
              <Feather name="star" size={20} color="#eab308" />
              <Text style={styles.settingText}>Starred messages</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <MediaLightboxModal
        visible={!!lightboxMedia}
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
      />

      <Modal visible={showStarredModal} transparent animationType="slide" onRequestClose={() => setShowStarredModal(false)}>
        <View style={[styles.overlay, { justifyContent: 'center', padding: 20 }]}>
          <View style={[styles.modalContent, { borderRadius: 20, maxHeight: '70%' }]}>
            <View style={styles.header}>
              <Text style={styles.title}>Starred Messages</Text>
              <TouchableOpacity onPress={() => setShowStarredModal(false)} style={styles.closeBtn}>
                <Feather name="x" size={22} color="#94a3b8" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ marginTop: 12 }}>
              {starredList.length === 0 ? (
                <Text style={{ color: '#64748b', textAlign: 'center', paddingVertical: 24 }}>No starred messages in this chat.</Text>
              ) : (
                starredList.map((m: any, idx: number) => (
                  <View key={m._id || idx} style={{ padding: 12, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.04)', marginBottom: 8 }}>
                    <Text style={{ color: '#f8fafc', fontSize: 14 }}>{m.content || '[Media]'}</Text>
                    <Text style={{ color: '#64748b', fontSize: 11, marginTop: 4 }}>
                      {m.createdAt ? new Date(m.createdAt).toLocaleString() : ''}
                    </Text>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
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
