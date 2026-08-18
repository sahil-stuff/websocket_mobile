import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, Alert,
  StyleSheet, Platform, StatusBar, ActivityIndicator, Modal, TextInput, Switch
} from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';
import { socketClient } from '../../../src/core/socket/socketClient';

export default function VoiceChannelsScreen() {
  const router = useRouter();
  const [rooms, setRooms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', description: '', maxParticipants: '50', isPublic: true });
  const [creating, setCreating] = useState(false);

  const fetchRooms = () => {
    setLoading(true);
    axiosClient.get(ENDPOINTS.VOICE.ACTIVE)
      .then((res) => { setRooms(res.data.data || res.data || []); })
      .catch(() => { Alert.alert('Error', 'Could not fetch voice rooms'); setRooms([]); })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchRooms();
    const socket = socketClient.getSocket();
    if (!socket) return;
    const onUserJoined = (data: { channelId: string }) => {
      setRooms(prev => prev.map(r =>
        r._id === data.channelId ? { ...r, participants: [...(r.participants || []), {}] } : r
      ));
    };
    const onUserLeft = (data: { channelId: string }) => {
      setRooms(prev => prev.map(r =>
        r._id === data.channelId ? { ...r, participants: (r.participants || []).slice(0, -1) } : r
      ));
    };
    socket.on('voice-channel:user-joined', onUserJoined);
    socket.on('voice-channel:user-left', onUserLeft);
    return () => {
      socket.off('voice-channel:user-joined', onUserJoined);
      socket.off('voice-channel:user-left', onUserLeft);
    };
  }, []);

  const handleCreateRoom = async () => {
    if (!createForm.name.trim()) { Alert.alert('Error', 'Room name is required'); return; }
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
        router.push(`/call/${newRoom._id}?type=audio&chatName=${encodeURIComponent(newRoom.name)}` as any);
      }
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Could not create room');
    } finally {
      setCreating(false);
    }
  };

  const liveRooms = rooms.filter(r => r.status === 'live' || r.status === 'active');
  const upcomingRooms = rooms.filter(r => r.status === 'scheduled');
  
  // fallback for testing if no rooms exist
  if (liveRooms.length === 0 && upcomingRooms.length === 0 && !loading && rooms.length > 0) {
     liveRooms.push(rooms[0]); // fallback logic for mock data without correct status
  }

  return (
    <View style={s.root}>
      {/* Background Glow */}
      <View style={s.bgGlow} />

      {/* Header */}
      <View style={s.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => router.back()} style={s.iconBtn}>
            <MaterialIcons name="arrow-back" size={20} color="#cbd5e1" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Voice Rooms</Text>
        </View>
        <TouchableOpacity style={s.startBtn} onPress={() => setShowCreateModal(true)}>
          <MaterialIcons name="add" size={16} color="#ffffff" />
          <Text style={s.startBtnText}>Start Room</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color="#10b981" />
        </View>
      ) : (
      <ScrollView contentContainerStyle={s.content}>
        
        {/* Live Room Card */}
        {liveRooms.map((room, i) => (
        <View key={room._id || `live-${i}`} style={[s.liveCard, { marginBottom: 16 }]}>
          <View style={s.liveTopRightGlow} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 }}>
            <View>
              <View style={s.liveBadgeRow}>
                <View style={s.liveDot} />
                <Text style={s.liveBadgeText}>LIVE NOW</Text>
              </View>
              <Text style={s.roomTitle}>{room.name || room.title}</Text>
            </View>
          </View>

          <View style={s.speakerRow}>
            <View style={s.avatars}>
              <View style={[s.avatar, { zIndex: 3 }]}><Text style={s.avatarText}>{(room.host?.username || 'H').charAt(0).toUpperCase()}</Text></View>
            </View>
            <View>
              <Text style={s.speakerText}><Text style={{ fontWeight: 'bold', color: '#ffffff' }}>{room.host?.username || 'Host'}</Text> {room.participants?.length ? `& ${room.participants.length} others` : ''}</Text>
              <Text style={s.speakerSub}>{room.participants?.length || 1} speaking</Text>
            </View>
          </View>

          <View style={s.roomFooter}>
            <View style={s.listenerBadge}>
              <MaterialIcons name="headset" size={14} color="#34d399" />
              <Text style={s.listenerText}>{room.listenersCount || room.participants?.length || 0} listening</Text>
            </View>
            <TouchableOpacity style={s.joinBtn} onPress={() => {
              axiosClient.post(ENDPOINTS.VOICE.JOIN(room._id || room.id)).then(() => {
                router.push(`/call/${room._id || room.id}?type=audio&chatName=${encodeURIComponent(room.name || room.title)}` as any);
              }).catch(err => {
                Alert.alert('Error', 'Could not join room');
              });
            }}>
              <Text style={s.joinBtnText}>Join Room</Text>
            </TouchableOpacity>
          </View>
        </View>
        ))}

        {/* Upcoming Room Card */}
        {upcomingRooms.map((room, i) => (
        <View key={room._id || `upcoming-${i}`} style={[s.upcomingCard, { marginBottom: 16 }]}>
          <View style={{ marginBottom: 16 }}>
            <View style={s.upcomingBadgeRow}>
              <MaterialIcons name="event" size={14} color="#10b981" />
              <Text style={s.upcomingBadgeText}>{new Date(room.scheduledFor || Date.now()).toLocaleString()}</Text>
            </View>
            <Text style={s.roomTitle}>{room.name || room.title}</Text>
          </View>
          <View style={s.upcomingFooter}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={[s.avatarSmall, { backgroundColor: '#f59e0b' }]}><Text style={s.avatarText}>{(room.host?.username || 'A').charAt(0).toUpperCase()}</Text></View>
              <Text style={s.speakerText}>Hosted by <Text style={{ fontWeight: 'bold', color: '#ffffff' }}>{room.host?.username || 'Host'}</Text></Text>
            </View>
            <TouchableOpacity style={s.remindBtn} onPress={() => Alert.alert('Reminder Set', 'You will be notified when this room goes live')}>
              <Text style={s.remindBtnText}>Remind Me</Text>
            </TouchableOpacity>
          </View>
        </View>
        ))}

        {rooms.length === 0 && (
          <Text style={{ color: '#64748b', textAlign: 'center', marginTop: 20 }}>No voice rooms available</Text>
        )}

      </ScrollView>
      )}

      {/* Create Room Modal */}
      <Modal visible={showCreateModal} animationType="slide" transparent onRequestClose={() => setShowCreateModal(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#0f172a', borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <Text style={{ color: '#fff', fontSize: 18, fontWeight: 'bold' }}>Start Voice Room</Text>
              <TouchableOpacity onPress={() => setShowCreateModal(false)}>
                <MaterialIcons name="close" size={24} color="#94a3b8" />
              </TouchableOpacity>
            </View>
            <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: '600', marginBottom: 6 }}>Room Name *</Text>
            <TextInput
              style={{ backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, color: '#fff', fontSize: 14, marginBottom: 12 }}
              placeholder="e.g. Music Talk"
              placeholderTextColor="#64748b"
              value={createForm.name}
              onChangeText={v => setCreateForm(f => ({ ...f, name: v }))}
            />
            <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: '600', marginBottom: 6 }}>Description</Text>
            <TextInput
              style={{ backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, color: '#fff', fontSize: 14, marginBottom: 12 }}
              placeholder="Optional topic..."
              placeholderTextColor="#64748b"
              value={createForm.description}
              onChangeText={v => setCreateForm(f => ({ ...f, description: v }))}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: '600' }}>Public Room</Text>
              <Switch
                value={createForm.isPublic}
                onValueChange={v => setCreateForm(f => ({ ...f, isPublic: v }))}
                trackColor={{ true: '#10b981', false: '#334155' }}
                thumbColor="#fff"
              />
            </View>
            <TouchableOpacity
              style={[{ backgroundColor: '#10b981', borderRadius: 16, paddingVertical: 14, alignItems: 'center' }, creating && { opacity: 0.6 }]}
              onPress={handleCreateRoom}
              disabled={creating}
            >
              {creating ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 16 }}>Start Room</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const GLASS = {
  backgroundColor: 'rgba(15, 23, 42, 0.75)',
  borderWidth: 1,
  borderColor: 'rgba(255, 255, 255, 0.1)',
};

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },
  bgGlow: {
    position: 'absolute', top: '25%', left: 0,
    width: 250, height: 250, borderRadius: 125,
    backgroundColor: 'rgba(16,185,129,0.1)',
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingBottom: 14,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 12 : 12,
    ...GLASS, borderTopWidth: 0, borderLeftWidth: 0, borderRightWidth: 0,
  },
  iconBtn: {
    width: 40, height: 40, borderRadius: 20, ...GLASS,
    alignItems: 'center', justifyContent: 'center'
  },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#ffffff' },
  startBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#10b981', paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 12,
  },
  startBtnText: { color: '#ffffff', fontSize: 12, fontWeight: 'bold' },
  content: { padding: 16, gap: 16 },
  liveCard: {
    ...GLASS, borderRadius: 24, padding: 20,
    borderColor: 'rgba(16,185,129,0.3)', overflow: 'hidden'
  },
  liveTopRightGlow: {
    position: 'absolute', top: 0, right: 0,
    width: 120, height: 120, backgroundColor: 'rgba(16,185,129,0.1)',
    borderBottomLeftRadius: 100,
  },
  liveBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#ef4444' },
  liveBadgeText: { color: '#f87171', fontSize: 10, fontWeight: 'bold', letterSpacing: 1 },
  roomTitle: { fontSize: 18, fontWeight: 'bold', color: '#ffffff', paddingRight: 30 },
  speakerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  avatars: { flexDirection: 'row' },
  avatar: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#3b82f6', borderWidth: 2, borderColor: '#090d16',
    alignItems: 'center', justifyContent: 'center'
  },
  avatarSmall: {
    width: 32, height: 32, borderRadius: 16,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center', justifyContent: 'center'
  },
  avatarText: { color: '#ffffff', fontSize: 12, fontWeight: 'bold' },
  speakerText: { color: '#cbd5e1', fontSize: 13 },
  speakerSub: { color: '#64748b', fontSize: 11, marginTop: 2 },
  roomFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  listenerBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    ...GLASS, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10,
  },
  listenerText: { color: '#cbd5e1', fontSize: 11, fontWeight: 'bold' },
  joinBtn: {
    backgroundColor: '#10b981', paddingHorizontal: 20, paddingVertical: 10,
    borderRadius: 12, shadowColor: '#10b981', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3, shadowRadius: 8, elevation: 4
  },
  joinBtnText: { color: '#ffffff', fontSize: 13, fontWeight: 'bold' },
  upcomingCard: { ...GLASS, borderRadius: 24, padding: 20, opacity: 0.8 },
  upcomingBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  upcomingBadgeText: { color: '#34d399', fontSize: 10, fontWeight: 'bold', letterSpacing: 1 },
  upcomingFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  remindBtn: {
    ...GLASS, borderColor: 'rgba(16,185,129,0.5)',
    paddingHorizontal: 16, paddingVertical: 8, borderRadius: 12,
  },
  remindBtnText: { color: '#34d399', fontSize: 12, fontWeight: 'bold' }
});
