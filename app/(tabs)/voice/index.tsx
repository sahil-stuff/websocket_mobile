import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, FlatList,
  StyleSheet, Platform, StatusBar, ActivityIndicator, TextInput, Switch,
  Dimensions, Image
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { MaterialIcons, Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';
import { socketClient } from '../../../src/core/socket/socketClient';
import { useDispatch, useSelector } from 'react-redux';
import { 
  fetchVoiceChannelBookmarks, 
  addVoiceChannelBookmark, 
  removeVoiceChannelBookmark 
} from '../../../src/features/voice/voiceSlice';
import { useTheme } from '../../../src/hooks/useTheme';
import { useToast } from '../../../src/context/ToastContext';
import { ModalWrapper } from '../../../src/components/ui/ModalWrapper';
import { VoiceSkeleton } from '../../../src/components/ui/VoiceSkeleton';
import { getMediaUrl } from '../../../src/utils/mediaUtils';

const { width } = Dimensions.get('window');

export default function VoiceChannelsScreen() {
  const router = useRouter();
  const { isDark, colors } = useTheme();
  const { showSuccess, showError } = useToast();
  const [rooms, setRooms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', description: '', maxParticipants: '50', isPublic: true });
  const [creating, setCreating] = useState(false);

  const fetchRooms = useCallback((silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    axiosClient.get(ENDPOINTS.VOICE.LIST)
      .then((res) => { setRooms(res.data.data || res.data || []); })
      .catch(() => {
        if (!silent) {
          showError('Could not fetch voice rooms');
          setRooms([]);
        }
      })
      .finally(() => {
        if (!silent) {
          setLoading(false);
        }
      });
  }, [showError]);

  useFocusEffect(
    useCallback(() => {
      fetchRooms(true);
    }, [fetchRooms])
  );

  useEffect(() => {
    fetchRooms(false);

    const onUserJoined = (data: { channelId: string }) => {
      setRooms(prev => prev.map(r =>
        (r._id || r.id) === data.channelId ? { ...r, participants: [...(r.participants || []), {}] } : r
      ));
    };
    const onUserLeft = (data: { channelId: string }) => {
      setRooms(prev => prev.map(r =>
        (r._id || r.id) === data.channelId ? { ...r, participants: (r.participants || []).slice(0, -1) } : r
      ));
    };
    const onChannelCreated = (data: any) => {
      const channel = data?.channel || data;
      const channelId = channel?._id || channel?.id;
      if (!channelId || channel?.isPublic === false) return;
      setRooms(prev => {
        if (prev.some(r => (r._id || r.id) === channelId)) return prev;
        return [channel, ...prev];
      });
    };
    const onChannelDeleted = (data: any) => {
      const deletedId = data?.channelId || data?._id || data?.id;
      if (!deletedId) return;
      setRooms(prev => prev.filter(r => (r._id || r.id) !== deletedId));
    };
    const onChannelUpdated = (data: any) => {
      const channel = data?.channel || data;
      const channelId = channel?._id || channel?.id || data?.channelId;
      if (!channelId) return;
      setRooms(prev => {
        if (channel?.isPublic === false) {
          return prev.filter(r => (r._id || r.id) !== channelId);
        }
        const exists = prev.some(r => (r._id || r.id) === channelId);
        if (!exists) {
          return [channel, ...prev];
        }
        return prev.map(r => ((r._id || r.id) === channelId ? { ...r, ...channel } : r));
      });
    };

    return socketClient.onSocketChange((socket) => {
      if (!socket) return;
      socket.on('voice-channel:user-joined', onUserJoined);
      socket.on('voice-channel:user-left', onUserLeft);
      socket.on('voice-channel:created', onChannelCreated);
      socket.on('voice-channel:deleted', onChannelDeleted);
      socket.on('voice-channel:updated', onChannelUpdated);
      return () => {
        socket.off('voice-channel:user-joined', onUserJoined);
        socket.off('voice-channel:user-left', onUserLeft);
        socket.off('voice-channel:created', onChannelCreated);
        socket.off('voice-channel:deleted', onChannelDeleted);
        socket.off('voice-channel:updated', onChannelUpdated);
      };
    });
  }, [fetchRooms]);
const dispatch = useDispatch<any>();
   const bookmarks = useSelector((state: any) => state.voice.bookmarks);

   const toggleBookmark = async (roomId: string) => {
     const isCurrentlyBookmarked = bookmarks.some(b => b.channelId === roomId);
     try {
       if (isCurrentlyBookmarked) {
         await dispatch(removeVoiceChannelBookmark(roomId)).unwrap();
       } else {
         await dispatch(addVoiceChannelBookmark(roomId)).unwrap();
       }
     } catch (error) {
       console.error('Failed to toggle bookmark', error);
     }
   };

  const handleCreateRoom = async () => {
    const trimmed = createForm.name.trim();
    if (!trimmed) { showError('Room name is required'); return; }
    if (trimmed.length < 3) { showError('Room name must be at least 3 characters'); return; }
    setCreating(true);
    try {
      const res = await axiosClient.post(ENDPOINTS.VOICE.CREATE, {
        name: createForm.name.trim(),
        description: createForm.description.trim(),
        maxParticipants: parseInt(createForm.maxParticipants) || 50,
        isPublic: createForm.isPublic,
      });
      const newRoom = res.data.data || res.data;
      setShowCreateModal(false);
      setCreateForm({ name: '', description: '', maxParticipants: '50', isPublic: true });
      if (newRoom?._id) {
        fetchRooms();
        axiosClient.post(ENDPOINTS.VOICE.JOIN(newRoom._id)).catch(() => {});
        socketClient.getSocket()?.emit('voice-channel:join-room', newRoom._id);
        router.push(`/voice-room/${newRoom._id}?roomName=${encodeURIComponent(newRoom.name)}&initialRole=host` as any);
      }
    } catch (err: any) {
      showError(err.response?.data?.error?.message || err.response?.data?.message || 'Could not create room');
    } finally {
      setCreating(false);
    }
  };

  const liveRooms = rooms.filter(r => r.status === 'live' || r.status === 'active');
  const upcomingRooms = rooms.filter(r => r.status === 'scheduled');
  
  // If no categorized rooms but rooms exist, fall back to showing all rooms as "live"
  // Use a derived variable instead of mutating the const-filtered array
  const displayedLiveRooms = liveRooms.length === 0 && upcomingRooms.length === 0 && rooms.length > 0
    ? rooms
    : liveRooms;

  return (
    <View style={[s.root, { backgroundColor: colors.bg }]}>
      <StatusBar barStyle={colors.statusBar} backgroundColor="transparent" translucent />
      
      {/* Immersive Background */}
      <LinearGradient colors={isDark ? ['#0f172a', '#020617'] : ['#f8fafc', '#e2e8f0']} style={StyleSheet.absoluteFill} />
      <View style={s.blob1} />
      <View style={s.blob2} />
      
      {/* Header */}
      <View style={s.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <TouchableOpacity onPress={() => router.back()} style={[s.iconBtn, { backgroundColor: colors.iconBg, borderColor: colors.cardBorder }]} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} activeOpacity={0.7}>
            <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={[s.headerTitle, { color: colors.textPrimary }]}>Voice Rooms</Text>
        </View>
        <TouchableOpacity onPress={() => setShowCreateModal(true)}>
          <LinearGradient colors={['#3b82f6', '#8b5cf6']} start={{x: 0, y: 0}} end={{x: 1, y: 1}} style={s.startBtn}>
            <Ionicons name="add" size={20} color="#ffffff" />
            <Text style={s.startBtnText}>Create</Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>

      {loading ? (
        <VoiceSkeleton />
      ) : (
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        
        <FlatList
          data={displayedLiveRooms}
          scrollEnabled={false}
          keyExtractor={(item, index) => item._id || item.id || `live-${index}`}
          ListEmptyComponent={() => (
            rooms.length === 0 ? (
              <View style={[s.glassEmptyState, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
                <View style={[s.emptyIconWrapper, { backgroundColor: colors.iconBg, borderColor: colors.cardBorder }]}>
                  <Ionicons name="mic-off-outline" size={48} color="#8b5cf6" />
                </View>
                <Text style={[s.emptyStateTitle, { color: colors.textPrimary }]}>It's quiet in here...</Text>
                <Text style={[s.emptyStateSub, { color: colors.textSecondary }]}>Be the first to start a conversation and invite your friends!</Text>
                <TouchableOpacity style={s.emptyActionBtn} onPress={() => setShowCreateModal(true)}>
                  <Ionicons name="add" size={16} color="#ffffff" />
                  <Text style={s.emptyActionText}>Create Room</Text>
                </TouchableOpacity>
              </View>
            ) : null
          )}
          renderItem={({ item: room, index: i }) => (
            <View style={[s.liveCardWrapper, { marginBottom: 16, borderColor: colors.cardBorder, backgroundColor: colors.cardBg }]}>
              <BlurView intensity={20} tint={isDark ? "dark" : "light"} style={s.liveCard}>
                <View style={s.cardTopRow}>
                  <View style={s.liveBadgeRow}>
                    <View style={s.liveDot} />
                    <Text style={s.liveBadgeText}>LIVE NOW</Text>
                  </View>
                  <View style={s.listenerBadge}>
                    <Ionicons name="headset" size={14} color={colors.textMuted} />
                    <Text style={[s.listenerText, { color: colors.textMuted }]}>{room.listenersCount || room.participants?.length || 0}</Text>
                  </View>
                </View>

                <Text style={[s.roomTitle, { color: colors.textPrimary }]} numberOfLines={2}>{room.name || room.title}</Text>
                {room.description ? <Text style={[s.roomDesc, { color: colors.textSecondary }]} numberOfLines={1}>{room.description}</Text> : null}

                <View style={s.speakerRow}>
                  <View style={s.avatars}>
                    <View style={[s.avatar, s.avatarHost, { zIndex: 3, borderColor: colors.cardBg, overflow: 'hidden' }]}>
                      {getMediaUrl(room.host?.avatar || room.host?.avatarUrl) ? (
                        <Image
                          source={{ uri: getMediaUrl(room.host?.avatar || room.host?.avatarUrl) }}
                          style={{ width: '100%', height: '100%' }}
                        />
                      ) : (
                        <Text style={s.avatarText}>{(room.host?.username || room.host?.name || 'H').charAt(0).toUpperCase()}</Text>
                      )}
                    </View>
                    {(room.participants || []).slice(0, 3).map((p: any, idx: number) => {
                      const pUser = p?.user || p;
                      const pAvatarUri = getMediaUrl(pUser?.avatar || pUser?.avatarUrl);
                      const pInitial = (pUser?.username || pUser?.name || pUser?.userName || 'U').charAt(0).toUpperCase();
                      return (
                        <View key={idx} style={[s.avatar, s.avatarParticipant, { zIndex: 2 - idx, marginLeft: -12, borderColor: colors.cardBg, overflow: 'hidden' }]}>
                          {pAvatarUri ? (
                            <Image source={{ uri: pAvatarUri }} style={{ width: '100%', height: '100%' }} />
                          ) : (
                            <Text style={s.avatarText}>{pInitial}</Text>
                          )}
                        </View>
                      );
                    })}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.speakerText, { color: colors.textSecondary }]} numberOfLines={1}>
                      <Text style={{ fontWeight: 'bold', color: colors.textPrimary }}>{room.host?.username || 'Host'}</Text> 
                      {room.participants?.length ? ` +${room.participants.length}` : ''}
                    </Text>
                    <Text style={[s.speakerSub, { color: colors.textMuted }]}>Speaking right now</Text>
                  </View>
                </View>

                <TouchableOpacity style={s.joinBtnWrapper} onPress={() => {
                  axiosClient.post(ENDPOINTS.VOICE.JOIN(room._id || room.id), { role: 'listener' }).then(() => {
                    router.push(`/voice-room/${room._id || room.id}?roomName=${encodeURIComponent(room.name || room.title)}` as any);
                  }).catch(() => {
                    // Navigate to room directly if already joined or fallback
                    router.push(`/voice-room/${room._id || room.id}?roomName=${encodeURIComponent(room.name || room.title)}` as any);
                  });
                }}>
                  <LinearGradient colors={['rgba(59,130,246,0.2)', 'rgba(139,92,246,0.2)']} style={s.joinBtn}>
                    <Text style={s.joinBtnText}>Join the Conversation</Text>
                    <Ionicons name="arrow-forward" size={16} color="#8b5cf6" />
                  </LinearGradient>
                </TouchableOpacity>
              </BlurView>
            </View>
          )}
        />
      </ScrollView>
      )}

      {/* Modern Create Room Modal */}
      <ModalWrapper
        visible={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="New Voice Room"
        position="bottom"
      >
        <View style={s.inputGroup}>
          <Text style={s.inputLabel}>ROOM TOPIC</Text>
          <TextInput
            style={s.inputField}
            placeholder="What do you want to talk about?"
            placeholderTextColor="#64748b"
            value={createForm.name}
            onChangeText={v => setCreateForm(f => ({ ...f, name: v }))}
            autoFocus
          />
        </View>

        <View style={s.inputGroup}>
          <Text style={s.inputLabel}>DESCRIPTION (OPTIONAL)</Text>
          <TextInput
            style={s.inputField}
            placeholder="Add some context for your guests..."
            placeholderTextColor="#64748b"
            value={createForm.description}
            onChangeText={v => setCreateForm(f => ({ ...f, description: v }))}
          />
        </View>

        <View style={s.switchRow}>
          <View>
            <Text style={s.switchTitle}>Public Room</Text>
            <Text style={s.switchDesc}>Anyone can see and join</Text>
          </View>
          <Switch
            value={createForm.isPublic}
            onValueChange={v => setCreateForm(f => ({ ...f, isPublic: v }))}
            trackColor={{ true: '#8b5cf6', false: '#334155' }}
            thumbColor="#fff"
          />
        </View>

        <TouchableOpacity disabled={creating} onPress={handleCreateRoom}>
          <LinearGradient colors={['#3b82f6', '#8b5cf6']} start={{x: 0, y: 0}} end={{x: 1, y: 1}} style={[s.submitBtn, creating && { opacity: 0.7 }]}>
            {creating ? <ActivityIndicator color="#fff" /> : (
              <>
                <Ionicons name="mic" size={20} color="#fff" />
                <Text style={s.submitBtnText}>Start Talking</Text>
              </>
            )}
          </LinearGradient>
        </TouchableOpacity>
      </ModalWrapper>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#020617' },
  blob1: {
    position: 'absolute', top: -100, right: -50,
    width: 300, height: 300, borderRadius: 150,
    backgroundColor: 'rgba(139, 92, 246, 0.15)',
    transform: [{ scale: 1.5 }],
  },
  blob2: {
    position: 'absolute', bottom: 100, left: -100,
    width: 250, height: 250, borderRadius: 125,
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    transform: [{ scale: 1.5 }],
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingBottom: 16,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 16 : 56,
  },
  iconBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center', justifyContent: 'center'
  },
  headerTitle: { fontSize: 24, fontWeight: '800', color: '#f8fafc', letterSpacing: 0.5 },
  startBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 16, paddingVertical: 10,
    borderRadius: 20, shadowColor: '#8b5cf6', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4, shadowRadius: 8, elevation: 5
  },
  startBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  content: { padding: 20, gap: 20, paddingBottom: 40 },
  
  liveCardWrapper: {
    borderRadius: 28, overflow: 'hidden',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)',
    backgroundColor: 'rgba(15,23,42,0.4)',
  },
  liveCard: { padding: 24 },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  liveBadgeRow: { 
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12,
    borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.3)'
  },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#ef4444' },
  liveBadgeText: { color: '#fca5a5', fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  listenerBadge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  listenerText: { color: '#94a3b8', fontSize: 13, fontWeight: '600' },
  
  roomTitle: { fontSize: 22, fontWeight: '800', color: '#f8fafc', marginBottom: 8, lineHeight: 28 },
  roomDesc: { fontSize: 14, color: '#94a3b8', marginBottom: 24, lineHeight: 20 },
  
  speakerRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 24 },
  avatars: { flexDirection: 'row', alignItems: 'center' },
  avatar: {
    width: 48, height: 48, borderRadius: 24,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 3, borderColor: '#0f172a',
  },
  avatarHost: { backgroundColor: '#8b5cf6' },
  avatarParticipant: { backgroundColor: '#3b82f6' },
  avatarText: { color: '#ffffff', fontSize: 16, fontWeight: 'bold' },
  speakerText: { color: '#cbd5e1', fontSize: 15, marginBottom: 4 },
  speakerSub: { color: '#64748b', fontSize: 13, fontWeight: '500' },
  
  joinBtnWrapper: { borderRadius: 16, overflow: 'hidden' },
  joinBtn: {
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8,
    paddingVertical: 16, borderWidth: 1, borderColor: 'rgba(139,92,246,0.3)',
    borderRadius: 16,
  },
  joinBtnText: { color: '#c4b5fd', fontSize: 15, fontWeight: '700' },

  emptyState: { alignItems: 'center', justifyContent: 'center', paddingVertical: 80, paddingHorizontal: 20 },
  emptyIconWrapper: {
    width: 96, height: 96, borderRadius: 48,
    backgroundColor: 'rgba(255,255,255,0.03)',
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)'
  },
  emptyStateTitle: { fontSize: 20, fontWeight: '700', color: '#f8fafc', marginBottom: 12 },
  emptyStateSub: { fontSize: 15, color: '#64748b', textAlign: 'center', lineHeight: 22 },
  glassEmptyState: {
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 24,
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  emptyActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#8b5cf6',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 16,
    marginTop: 16,
  },
  emptyActionText: { color: '#ffffff', fontSize: 14, fontWeight: 'bold' },

  modalOverlay: { flex: 1, justifyContent: 'flex-end' },
  modalContainer: {
    backgroundColor: '#0f172a', borderTopLeftRadius: 32, borderTopRightRadius: 32,
    padding: 24, paddingBottom: Platform.OS === 'ios' ? 40 : 24,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderBottomWidth: 0,
    shadowColor: '#000', shadowOffset: { width: 0, height: -10 }, shadowOpacity: 0.5, shadowRadius: 20,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 },
  modalTitle: { color: '#f8fafc', fontSize: 22, fontWeight: '800' },
  modalCloseBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.05)', alignItems: 'center', justifyContent: 'center'
  },
  inputGroup: { marginBottom: 24 },
  inputLabel: { color: '#94a3b8', fontSize: 11, fontWeight: '800', letterSpacing: 1, marginBottom: 8 },
  inputField: {
    backgroundColor: 'rgba(0,0,0,0.2)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    borderRadius: 16, paddingHorizontal: 16, paddingVertical: 16,
    color: '#f8fafc', fontSize: 16,
  },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 },
  switchTitle: { color: '#f8fafc', fontSize: 16, fontWeight: '600', marginBottom: 4 },
  switchDesc: { color: '#64748b', fontSize: 13 },
  submitBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12,
    borderRadius: 20, paddingVertical: 18,
    shadowColor: '#8b5cf6', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.4, shadowRadius: 16, elevation: 8
  },
  submitBtnText: { color: '#ffffff', fontWeight: '800', fontSize: 16, letterSpacing: 0.5 }
});
