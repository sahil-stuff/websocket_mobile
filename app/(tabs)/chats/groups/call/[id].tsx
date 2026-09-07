import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, StatusBar,
  ActivityIndicator, Alert, FlatList,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDispatch, useSelector } from 'react-redux';
import { MaterialIcons } from '@expo/vector-icons';
import { RootState, AppDispatch } from '../../../../../src/store';
import { callEnded, callUserJoined, callUserLeft } from '../../../../../src/features/groups/groupSlice';
import { socketClient } from '../../../../../src/core/socket/socketClient';

export default function GroupCallScreen() {
  const { id, type: callTypeParam } = useLocalSearchParams<{ id: string; type: string }>();
  const callType = (callTypeParam === 'video' ? 'video' : 'audio') as 'audio' | 'video';
  const dispatch = useDispatch<AppDispatch>();
  const router = useRouter();

  const currentUser = useSelector((s: RootState) => s.auth.user);
  const group = useSelector((s: RootState) => s.groups.currentGroup);

  const [status, setStatus] = useState<'initiating' | 'ringing' | 'active' | 'ended'>('initiating');
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isSpeaker, setIsSpeaker] = useState(true);
  const [participants, setParticipants] = useState<any[]>([]);
  const [callId, setCallId] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);

  const durationTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const callTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callIdRef = useRef<string | null>(null);
  // A ref to track current status — avoids stale closure in callTimeout handler
  const statusRef = useRef<'initiating' | 'ringing' | 'active' | 'ended'>('initiating');

  // ─── Lifecycle ───────────────────────────────────────────────────────────────

  useEffect(() => {
    const socket = socketClient.getSocket();
    if (!socket) {
      Alert.alert('Error', 'Not connected to server. Please try again.');
      safeGoBack();
      return;
    }

    // Listen for events BEFORE emitting initiate
    socket.on('group:call:initiated', onInitiated);
    socket.on('group:call:user-joined', onUserJoined);
    socket.on('group:call:member-joined', onUserJoined);
    socket.on('group:call:user-left', onUserLeft);
    socket.on('group:call:ended', onCallEnded);
    socket.on('group:call:ring-cancelled', onCallEnded);

    // Self-join as first participant
    setParticipants([{
      _id: currentUser?._id,
      name: currentUser?.name || 'You',
      isMe: true,
    }]);

    // Emit initiate — backend will ring all group members
    socket.emit('group:call:initiate', { groupId: id, callType });
    setStatus('ringing');
    statusRef.current = 'ringing';

    // Auto-end if no one joins in 60s — reads statusRef to avoid stale closure
    callTimeout.current = setTimeout(() => {
      if (statusRef.current !== 'active') {
        Alert.alert('No Answer', 'No one joined the call.');
        endCall();
      }
    }, 60000);

    return () => {
      cleanup();
      socket.off('group:call:initiated', onInitiated);
      socket.off('group:call:user-joined', onUserJoined);
      socket.off('group:call:member-joined', onUserJoined);
      socket.off('group:call:user-left', onUserLeft);
      socket.off('group:call:ended', onCallEnded);
      socket.off('group:call:ring-cancelled', onCallEnded);
    };
  }, []);

  // Duration timer
  useEffect(() => {
    if (status === 'active') {
      durationTimer.current = setInterval(() => setDuration(d => d + 1), 1000);
    } else {
      if (durationTimer.current) clearInterval(durationTimer.current);
    }
    return () => { if (durationTimer.current) clearInterval(durationTimer.current); };
  }, [status]);

  // ─── Socket Event Handlers ───────────────────────────────────────────────────

  const onInitiated = useCallback((data: any) => {
    const cid = data.callId || data.callID;
    setCallId(cid);
    callIdRef.current = cid;

    // Join the call room immediately as the initiator
    const socket = socketClient.getSocket();
    if (socket && cid) {
      socket.emit('group:call:join', { groupId: id, callId: cid, callType });
    }
  }, [id, callType]);

  const onUserJoined = useCallback((data: any) => {
    if (callTimeout.current) clearTimeout(callTimeout.current);
    setStatus('active');
    statusRef.current = 'active';

    const user = data.user || data.member || {
      _id: data.userId,
      name: data.userName || data.name || 'Participant',
    };

    setParticipants(prev => {
      const exists = prev.some(p => p._id === user._id);
      if (exists || user._id === currentUser?._id) return prev;
      return [...prev, user];
    });

    dispatch(callUserJoined({ callId: callIdRef.current || '', user }));
  }, [currentUser?._id]);

  const onUserLeft = useCallback((data: any) => {
    const userId = data.userId || data.user?._id;
    setParticipants(prev => prev.filter(p => p._id !== userId));
    dispatch(callUserLeft({ callId: callIdRef.current || '', userId }));
  }, []);

  const safeGoBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(`/(tabs)/chats/groups/${id}` as any);
    }
  }, [id, router]);

  const onCallEnded = useCallback(() => {
    cleanup();
    setStatus('ended');
    dispatch(callEnded({}));
    setTimeout(() => safeGoBack(), 1200);
  }, [safeGoBack]);

  // ─── Actions ─────────────────────────────────────────────────────────────────

  const endCall = useCallback(() => {
    const socket = socketClient.getSocket();
    if (socket) {
      if (callIdRef.current) {
        socket.emit('group:call:end', { groupId: id, callId: callIdRef.current });
      } else {
        socket.emit('group:call:leave', { groupId: id });
      }
    }
    cleanup();
    dispatch(callEnded({}));
    safeGoBack();
  }, [id, safeGoBack]);

  const cleanup = () => {
    if (durationTimer.current) clearInterval(durationTimer.current);
    if (callTimeout.current) clearTimeout(callTimeout.current);
  };

  const toggleMute = () => {
    setIsMuted(v => {
      const socket = socketClient.getSocket();
      if (socket && callIdRef.current) {
        socket.emit('group:call:toggle-audio', { groupId: id, callId: callIdRef.current, muted: !v });
      }
      return !v;
    });
  };

  const toggleCamera = () => {
    setIsCameraOff(v => {
      const socket = socketClient.getSocket();
      if (socket && callIdRef.current) {
        socket.emit('group:call:toggle-video', { groupId: id, callId: callIdRef.current, videoOff: !v });
      }
      return !v;
    });
  };

  // ─── Helpers ─────────────────────────────────────────────────────────────────

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const statusLabel = () => {
    if (status === 'initiating') return 'Connecting…';
    if (status === 'ringing') return 'Ringing…';
    if (status === 'active') return formatDuration(duration);
    return 'Call Ended';
  };

  // ─── Render Participant Tile ──────────────────────────────────────────────────

  const renderParticipant = ({ item }: { item: any }) => (
    <View style={s.participantTile}>
      <View style={[s.participantAvatar, item.isMuted && s.participantAvatarMuted]}>
        <Text style={s.participantAvatarText}>
          {(item.name || '?')[0].toUpperCase()}
        </Text>
      </View>
      <Text style={s.participantName} numberOfLines={1}>
        {item.isMe ? `${item.name} (You)` : item.name}
      </Text>
      {item.isMuted && (
        <MaterialIcons name="mic-off" size={12} color="#ef4444" style={{ marginTop: 2 }} />
      )}
    </View>
  );

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>

        {/* Top bar */}
        <View style={s.topBar}>
          <View style={s.groupInfo}>
            <View style={s.groupAvatar}>
              <Text style={s.groupAvatarText}>{(group?.name || 'G')[0].toUpperCase()}</Text>
            </View>
            <View>
              <Text style={s.groupName}>{group?.name || 'Group Call'}</Text>
              <View style={s.statusRow}>
                {status === 'initiating' && (
                  <ActivityIndicator size="small" color="#64748b" style={{ marginRight: 6 }} />
                )}
                <Text style={[s.statusText, status === 'active' && s.statusTextActive]}>
                  {statusLabel()}
                </Text>
                {callType === 'video'
                  ? <MaterialIcons name="videocam" size={14} color="#3b82f6" style={{ marginLeft: 6 }} />
                  : <MaterialIcons name="call" size={14} color="#22c55e" style={{ marginLeft: 6 }} />}
              </View>
            </View>
          </View>
        </View>

        {/* Participants grid */}
        <View style={s.participantsContainer}>
          {participants.length === 0 ? (
            <View style={s.centerBox}>
              <MaterialIcons name="group" size={64} color="rgba(255,255,255,0.1)" />
              <Text style={s.centerText}>Waiting for others to join…</Text>
            </View>
          ) : (
            <FlatList
              data={participants}
              keyExtractor={(item, index) => item._id || `participant-${index}`}
              renderItem={renderParticipant}
              numColumns={2}
              contentContainerStyle={s.participantsList}
            />
          )}
        </View>

        {/* Controls */}
        <View style={s.controlBar}>
          <TouchableOpacity
            style={[s.controlBtn, isMuted && s.controlBtnRed]}
            onPress={toggleMute}
          >
            <MaterialIcons name={isMuted ? 'mic-off' : 'mic'} size={24} color={isMuted ? '#ef4444' : '#f1f5f9'} />
            <Text style={s.controlLabel}>{isMuted ? 'Unmute' : 'Mute'}</Text>
          </TouchableOpacity>

          {callType === 'video' && (
            <TouchableOpacity
              style={[s.controlBtn, isCameraOff && s.controlBtnRed]}
              onPress={toggleCamera}
            >
              <MaterialIcons name={isCameraOff ? 'videocam-off' : 'videocam'} size={24} color={isCameraOff ? '#ef4444' : '#f1f5f9'} />
              <Text style={s.controlLabel}>{isCameraOff ? 'Start Cam' : 'Camera'}</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={s.controlBtn}
            onPress={() => setIsSpeaker(v => !v)}
          >
            <MaterialIcons name={isSpeaker ? 'volume-up' : 'volume-off'} size={24} color="#f1f5f9" />
            <Text style={s.controlLabel}>{isSpeaker ? 'Speaker' : 'Earpiece'}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={s.endCallBtn} onPress={endCall}>
            <MaterialIcons name="call-end" size={28} color="#fff" />
            <Text style={s.endCallLabel}>End</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#060b14' },

  topBar: {
    paddingHorizontal: 20, paddingVertical: 16,
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  groupInfo: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  groupAvatar: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(13,89,242,0.25)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(13,89,242,0.4)',
  },
  groupAvatarText: { color: '#0d59f2', fontWeight: '800', fontSize: 18 },
  groupName: { color: '#f1f5f9', fontWeight: '700', fontSize: 17 },
  statusRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  statusText: { color: '#64748b', fontSize: 13 },
  statusTextActive: { color: '#22c55e' },

  participantsContainer: { flex: 1 },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  centerText: { color: '#64748b', fontSize: 15 },
  participantsList: { padding: 16 },
  participantTile: {
    flex: 1, margin: 6,
    backgroundColor: 'rgba(15,23,42,0.8)',
    borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)',
    padding: 16, alignItems: 'center', gap: 8, minHeight: 130,
  },
  participantAvatar: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: 'rgba(13,89,242,0.2)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: 'rgba(13,89,242,0.4)',
  },
  participantAvatarMuted: { borderColor: 'rgba(239,68,68,0.5)' },
  participantAvatarText: { color: '#0d59f2', fontWeight: '700', fontSize: 22 },
  participantName: { color: '#f1f5f9', fontSize: 13, fontWeight: '600', textAlign: 'center' },

  controlBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly',
    paddingVertical: 20, paddingHorizontal: 16,
    borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.06)',
    backgroundColor: 'rgba(9,13,22,0.95)',
  },
  controlBtn: {
    alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 20, paddingVertical: 14, paddingHorizontal: 18, minWidth: 70,
  },
  controlBtnRed: { backgroundColor: 'rgba(239,68,68,0.12)' },
  controlLabel: { color: '#94a3b8', fontSize: 11, fontWeight: '500' },
  endCallBtn: {
    alignItems: 'center', gap: 6,
    backgroundColor: '#ef4444', borderRadius: 20,
    paddingVertical: 14, paddingHorizontal: 20, minWidth: 80,
    shadowColor: '#ef4444', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5, shadowRadius: 10, elevation: 8,
  },
  endCallLabel: { color: '#fff', fontSize: 11, fontWeight: '700' },
});
