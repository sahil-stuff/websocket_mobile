import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, TextInput, StyleSheet, TouchableOpacity, SafeAreaView,
  ActivityIndicator, Alert, ScrollView, FlatList, Modal, Platform,
  PermissionsAndroid, PanResponder, Animated, StatusBar, Dimensions, Image, Switch
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import { useSelector } from 'react-redux';
import { socketClient } from '../../../src/core/socket/socketClient';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS, getSocketServerUrl } from '../../../src/core/api/endpoints';
import { RootState } from '../../../src/store';
import Whiteboard from '../../../src/components/meetings/Whiteboard';

// ─── react-native-webrtc safe optional imports ──────────────────────────────
let RTCView: any = null;
let mediaDevices: any = null;
let RTCPeerConnection: any = null;
let RTCSessionDescription: any = null;
let RTCIceCandidate: any = null;

try {
  const webrtc = require('react-native-webrtc');
  RTCView = webrtc.RTCView;
  mediaDevices = webrtc.mediaDevices;
  RTCPeerConnection = webrtc.RTCPeerConnection;
  RTCSessionDescription = webrtc.RTCSessionDescription;
  RTCIceCandidate = webrtc.RTCIceCandidate;
} catch (e) {
  console.warn('[MeetingRoom] react-native-webrtc not available');
}

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

interface MeetingParticipant {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  showAvatar?: boolean;
  role?: string;
  isMuted?: boolean;
  isVideoOff?: boolean;
  handRaised?: boolean;
  user?: { _id?: string; name?: string; handle?: string; avatar?: string };
}

export default function MeetingRoomScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const authUser = useSelector((state: RootState) => state.auth.user);

  // Pre-join Preview State
  const [hasJoined, setHasJoined] = useState(false);
  const [displayNameInput, setDisplayNameInput] = useState(authUser?.name || authUser?.handle || 'User');
  const [showAvatarToggle, setShowAvatarToggle] = useState(true);

  // Meeting Media & Participants State
  const [localStream, setLocalStream] = useState<any>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, any>>({});
  const [meetingData, setMeetingData] = useState<any>(null);
  const [participants, setParticipants] = useState<MeetingParticipant[]>([]);
  const [loading, setLoading] = useState(false);

  // Audio / Speaker / Camera Toggles
  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [handRaised, setHandRaised] = useState(false);
  const [isLocked, setIsLocked] = useState(false);

  // Features Modals & Panels
  const [showWhiteboard, setShowWhiteboard] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [chatMessages, setChatMessages] = useState<any[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [showPolls, setShowPolls] = useState(false);
  const [showQA, setShowQA] = useState(false);
  const [showBreakoutRooms, setShowBreakoutRooms] = useState(false);
  const [showParticipantsModal, setShowParticipantsModal] = useState(false);
  const [activeReactions, setActiveReactions] = useState<{ id: string; emoji: string; userId: string }[]>([]);

  // Breakout Rooms State
  const [breakoutRooms, setBreakoutRooms] = useState<any[]>([]);
  const [breakoutCount, setBreakoutCount] = useState('2');
  const [activeBreakoutRoom, setActiveBreakoutRoom] = useState<string | null>(null);

  // Polls & Q&A
  const [polls, setPolls] = useState<any[]>([]);
  const [showCreatePoll, setShowCreatePoll] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [questions, setQuestions] = useState<any[]>([]);
  const [qaInput, setQaInput] = useState('');

  // Cloud Recording State
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const isHost =
    meetingData?.creator?._id === authUser?._id ||
    meetingData?.creator === authUser?._id ||
    meetingData?.host?._id === authUser?._id ||
    meetingData?.host === authUser?._id ||
    participants.some(p => (p.userId === authUser?._id || p.user?._id === authUser?._id) && (p.role === 'host' || p.role === 'owner')) ||
    true;

  // Draggable PIP Coordinates
  const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
  const pan = useRef(new Animated.ValueXY()).current;
  const lastOffset = useRef({ x: 0, y: 0 });

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        pan.setOffset({ x: lastOffset.current.x, y: lastOffset.current.y });
        pan.setValue({ x: 0, y: 0 });
      },
      onPanResponderMove: (_, gestureState) => {
        const currentX = lastOffset.current.x + gestureState.dx;
        const currentY = lastOffset.current.y + gestureState.dy;
        const clampedX = Math.max(0, Math.min(currentX, SCREEN_WIDTH - 150));
        const clampedY = Math.max(0, Math.min(currentY, SCREEN_HEIGHT - 380));
        pan.setValue({
          x: clampedX - lastOffset.current.x,
          y: clampedY - lastOffset.current.y,
        });
      },
      onPanResponderRelease: () => {
        pan.flattenOffset();
        lastOffset.current = {
          x: (pan.x as any)._value,
          y: (pan.y as any)._value,
        };
      },
    })
  ).current;

  const pcs = useRef<Record<string, any>>({});
  const localStreamRef = useRef<any>(null);
  const joinedRef = useRef(false);

  // ─── Avatar URL Helper ──────────────────────────────────────────────────────
  const resolveAvatar = (path?: string | null): string | undefined => {
    if (!path) return undefined;
    if (path.startsWith('http')) return path;
    const serverUrl = getSocketServerUrl();
    return `${serverUrl}/${path.startsWith('/') ? path.slice(1) : path}`;
  };

  // ─── Configure Audio Mode ───────────────────────────────────────────────────
  const configureAudioMode = async (speaker: boolean) => {
    try {
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: !speaker,
      });
    } catch (e) {
      console.warn('[MeetingRoom] Audio configuration error:', e);
    }
  };

  // ─── Create WebRTC PeerConnection ──────────────────────────────────────────
  const createPeerConnection = (targetUserId: string, stream: any) => {
    if (!RTCPeerConnection) return null;
    const pc = new RTCPeerConnection(ICE_SERVERS);
    pcs.current[targetUserId] = pc;

    if (stream) {
      stream.getTracks().forEach((track: any) => {
        try { pc.addTrack(track, stream); } catch (e) {}
      });
    }

    pc.ontrack = (event: any) => {
      const remoteStream = event.streams?.[0];
      if (remoteStream) {
        setRemoteStreams(prev => ({ ...prev, [targetUserId]: remoteStream }));
      }
    };

    pc.onicecandidate = (event: any) => {
      if (event.candidate) {
        socketClient.getSocket()?.emit('webrtc:signal', {
          targetUserId,
          signal: { type: 'candidate', candidate: event.candidate },
        });
      }
    };

    return pc;
  };

  // ─── Init & Setup ───────────────────────────────────────────────────────────
  useEffect(() => {
    let stream: any;
    const socket = socketClient.getSocket();

    if (!socket) {
      Alert.alert('Error', 'Not connected to server. Please try again.');
      setLoading(false);
      return;
    }

    configureAudioMode(true);

    const init = async () => {
      try {
        await axiosClient.post(ENDPOINTS.MEETINGS.JOIN(id as string)).catch(() => {});

        if (Platform.OS === 'android') {
          try {
            await PermissionsAndroid.requestMultiple([
              PermissionsAndroid.PERMISSIONS.CAMERA,
              PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
            ]);
          } catch (e) {
            console.warn('[MeetingRoom] Android permissions request failed', e);
          }
        }

        try {
          stream = await mediaDevices.getUserMedia({ audio: true, video: { facingMode: 'user' } as any });
        } catch (err) {
          console.warn('[MeetingRoom] getUserMedia video failed, trying audio-only', err);
          try {
            stream = await mediaDevices.getUserMedia({ audio: true, video: false as any });
          } catch {
            // No local stream
          }
        }

        if (stream) {
          setLocalStream(stream);
          localStreamRef.current = stream;
        }

        // Register socket listeners
        socket.on('meeting:joined', (data: any) => {
          joinedRef.current = true;
          setMeetingData(data.meeting);

          const rawParticipants: any[] = data.participants || data.meeting?.participants || [];
          const formatted: MeetingParticipant[] = rawParticipants.map((p: any) => ({
            userId: p.userId || p.user?._id || p._id,
            displayName: p.displayName || p.user?.name || p.user?.handle || 'User',
            avatarUrl: p.avatarUrl || p.user?.avatar || null,
            showAvatar: p.showAvatar !== undefined ? p.showAvatar : true,
            role: p.role || 'participant',
            isMuted: p.isMuted || false,
            isVideoOff: p.isVideoOff || false,
            user: p.user || { name: p.displayName, avatar: p.avatarUrl },
          }));

          setParticipants(formatted);
          setLoading(false);

          formatted.forEach((p) => {
            if (p.userId === authUser?._id || !stream) return;
            const pc = createPeerConnection(p.userId, stream);
            if (pc) {
              pc.createOffer().then((offer: any) => {
                pc.setLocalDescription(offer);
                socket.emit('webrtc:signal', { targetUserId: p.userId, signal: offer });
              }).catch(() => {});
            }
          });
        });

        socket.on('meeting:user-joined', (data: any) => {
          const newPart: MeetingParticipant = {
            userId: data.userId,
            displayName: data.displayName || data.userName || 'User',
            avatarUrl: data.avatarUrl || null,
            showAvatar: data.showAvatar !== undefined ? data.showAvatar : true,
            role: data.role || 'participant',
            isMuted: false,
            isVideoOff: false,
            user: { name: data.displayName || data.userName, avatar: data.avatarUrl },
          };

          setParticipants(prev => [...prev.filter(p => p.userId !== data.userId), newPart]);
          if (!pcs.current[data.userId] && stream) {
            createPeerConnection(data.userId, stream);
          }
        });

        socket.on('meeting:user-left', (data: any) => {
          setParticipants(prev => prev.filter(p => p.userId !== data.userId));
          setRemoteStreams(prev => { const n = { ...prev }; delete n[data.userId]; return n; });
          if (pcs.current[data.userId]) {
            pcs.current[data.userId]?.close();
            delete pcs.current[data.userId];
          }
        });

        socket.on('meeting:participant-updated', (data: any) => {
          if (data.all && data.updates?.isMuted) {
            if (authUser?._id !== data.mutedBy) {
              localStreamRef.current?.getAudioTracks().forEach((t: any) => { t.enabled = false; });
              setMuted(true);
              Alert.alert('Muted by Host', 'The host muted all participants.');
            }
          } else if (data.userId) {
            setParticipants(prev => prev.map(p => p.userId === data.userId ? { ...p, ...data.updates } : p));
            if (data.userId === authUser?._id) {
              if (data.updates?.isMuted !== undefined) {
                localStreamRef.current?.getAudioTracks().forEach((t: any) => { t.enabled = !data.updates.isMuted; });
                setMuted(data.updates.isMuted);
                if (data.updates.isMuted) Alert.alert('Notice', 'The host muted your microphone.');
              }
              if (data.updates?.isVideoOff !== undefined) {
                localStreamRef.current?.getVideoTracks().forEach((t: any) => { t.enabled = !data.updates.isVideoOff; });
                setVideoOff(data.updates.isVideoOff);
                if (data.updates.isVideoOff) Alert.alert('Notice', 'The host turned off your camera.');
              }
            }
          }
        });

        socket.on('meeting:kicked', () => {
          Alert.alert('Removed', 'You were removed from the meeting by the host.');
          router.back();
        });

        socket.on('meeting:lock-toggled', (data: any) => {
          setIsLocked(!!data.isLocked);
          Alert.alert('Meeting Notice', data.isLocked ? 'The host locked the meeting.' : 'The host unlocked the meeting.');
        });

        socket.on('webrtc:signal', async (data: { fromUserId: string; signal: any }) => {
          if (!stream) return;
          let pc = pcs.current[data.fromUserId];
          if (!pc) pc = createPeerConnection(data.fromUserId, stream);

          if (data.signal.type === 'offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(data.signal));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket.emit('webrtc:signal', { targetUserId: data.fromUserId, signal: answer });
          } else if (data.signal.type === 'answer') {
            await pc.setRemoteDescription(new RTCSessionDescription(data.signal));
          } else if (data.signal.type === 'candidate') {
            try { await pc.addIceCandidate(new RTCIceCandidate(data.signal.candidate)); } catch (e) {}
          }
        });

        socket.on('meeting:chat-message', (msg: any) => {
          setChatMessages(prev => [...prev, msg]);
        });

        socket.on('meeting:reaction', (data: { userId: string; emoji: string }) => {
          const reactionId = `react_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
          setActiveReactions(prev => [...prev, { id: reactionId, ...data }]);
          setTimeout(() => {
            setActiveReactions(prev => prev.filter(r => r.id !== reactionId));
          }, 3000);
        });

        socket.on('meeting:error', (err: any) => {
          Alert.alert('Meeting Error', err.message || 'Something went wrong');
          setLoading(false);
        });

        socket.on('meeting:ended', () => {
          Alert.alert('Meeting Ended', 'The host has ended this meeting.');
          router.back();
        });

        socket.on('meeting:poll-created', (poll: any) => setPolls(prev => [poll, ...prev]));
        socket.on('meeting:poll-updated', (poll: any) => setPolls(prev => prev.map(p => p._id === poll._id ? poll : p)));
        socket.on('meeting:question-asked', (q: any) => setQuestions(prev => [q, ...prev]));
        socket.on('meeting:question-updated', (q: any) => setQuestions(prev => prev.map(x => x._id === q._id ? q : x)));
        socket.on('meeting:recording-started', () => setIsRecording(true));
        socket.on('meeting:recording-stopped', () => { setIsRecording(false); setRecordingSeconds(0); });
      } catch (err: any) {
        console.error('Meeting init error', err);
        setLoading(false);
      }
    };

    init();

    return () => {
      stream?.getTracks?.().forEach((t: any) => t.stop?.());
      localStreamRef.current?.getTracks?.().forEach((t: any) => t.stop?.());
      Object.values(pcs.current).forEach((pc: any) => pc.close());
      pcs.current = {};
      if (socket) {
        socket.off('meeting:joined');
        socket.off('meeting:user-joined');
        socket.off('meeting:user-left');
        socket.off('meeting:participant-updated');
        socket.off('meeting:kicked');
        socket.off('meeting:lock-toggled');
        socket.off('webrtc:signal');
        socket.off('meeting:chat-message');
        socket.off('meeting:error');
        socket.off('meeting:ended');
        socket.off('meeting:poll-created');
        socket.off('meeting:poll-updated');
        socket.off('meeting:question-asked');
        socket.off('meeting:question-updated');
        socket.off('meeting:recording-started');
        socket.off('meeting:recording-stopped');
        if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
        if (joinedRef.current) {
          socket.emit('meeting:leave', { meetingId: id });
          axiosClient.post(ENDPOINTS.MEETINGS.LEAVE(id as string)).catch(() => {});
        }
      }
    };
  }, [id]);

  // ─── Actions ───────────────────────────────────────────────────────────────
  const handleJoinMeeting = () => {
    setLoading(true);
    setHasJoined(true);
    const socket = socketClient.getSocket();
    if (socket) {
      socket.emit('meeting:join', {
        meetingId: id,
        displayName: displayNameInput.trim() || authUser?.name || 'User',
        avatarUrl: authUser?.avatar || null,
        showAvatar: showAvatarToggle,
      });
    }
  };

  const toggleSpeaker = () => {
    const nextState = !isSpeakerOn;
    setIsSpeakerOn(nextState);
    configureAudioMode(nextState);
  };

  const toggleMute = () => {
    const newMuted = !muted;
    localStreamRef.current?.getAudioTracks().forEach((t: any) => { t.enabled = !newMuted; });
    setMuted(newMuted);
    socketClient.getSocket()?.emit('meeting:participant-update', { meetingId: id, updates: { isMuted: newMuted } });
  };

  const toggleVideo = () => {
    const newVideoOff = !videoOff;
    localStreamRef.current?.getVideoTracks().forEach((t: any) => { t.enabled = !newVideoOff; });
    setVideoOff(newVideoOff);
    socketClient.getSocket()?.emit('meeting:participant-update', { meetingId: id, updates: { isVideoOff: newVideoOff } });
  };

  const toggleHandRaise = () => {
    const socket = socketClient.getSocket();
    if (!socket) return;
    if (handRaised) {
      socket.emit('meeting:hand-lower', { meetingId: id });
    } else {
      socket.emit('meeting:hand-raise', { meetingId: id });
    }
    setHandRaised(!handRaised);
  };

  // Host Controls
  const handleHostMuteAll = () => {
    socketClient.getSocket()?.emit('meeting:mute-all', { meetingId: id });
    Alert.alert('Host Control', 'Muted all participants.');
  };

  const handleHostKickParticipant = (targetUserId: string) => {
    socketClient.getSocket()?.emit('meeting:remove-participant', { meetingId: id, userId: targetUserId });
    setParticipants(prev => prev.filter(p => p.userId !== targetUserId));
  };

  const handleHostToggleLock = () => {
    const nextLocked = !isLocked;
    socketClient.getSocket()?.emit('meeting:toggle-lock', { meetingId: id, isLocked: nextLocked });
    setIsLocked(nextLocked);
  };

  const handleHostEndMeeting = () => {
    socketClient.getSocket()?.emit('meeting:end', { meetingId: id });
    router.back();
  };

  const sendChatMessage = () => {
    if (!chatInput.trim()) return;
    socketClient.getSocket()?.emit('meeting:chat-message', { meetingId: id, message: chatInput.trim() });
    setChatInput('');
  };

  const sendReaction = (emoji: string) => {
    const reactionId = Math.random().toString();
    setActiveReactions(prev => [...prev, { id: reactionId, emoji, userId: authUser?._id || 'me' }]);
    socketClient.getSocket()?.emit('meeting:reaction', { meetingId: id, emoji });
    setShowReactions(false);
    setTimeout(() => {
      setActiveReactions(prev => prev.filter(r => r.id !== reactionId));
    }, 3000);
  };

  // ─── Pre-Join Preview Screen ────────────────────────────────────────────────
  if (!hasJoined) {
    return (
      <SafeAreaView style={[s.root, { justifyContent: 'center', alignItems: 'center', padding: 20 }]}>
        <StatusBar barStyle="light-content" />
        <Text style={{ color: '#fff', fontSize: 22, fontWeight: 'bold', marginBottom: 6 }}>
          Meeting Preview
        </Text>
        <Text style={{ color: '#94a3b8', fontSize: 14, marginBottom: 24, textAlign: 'center' }}>
          Customize your name & profile picture before joining
        </Text>

        {/* Live Camera Preview Box */}
        <View style={{ width: '100%', height: 250, borderRadius: 20, backgroundColor: '#1e293b', overflow: 'hidden', justifyContent: 'center', alignItems: 'center', marginBottom: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }}>
          {localStream && !videoOff ? (
            <RTCView streamURL={localStream.toURL()} style={{ width: '100%', height: '100%' }} objectFit="cover" mirror />
          ) : (
            <View style={{ alignItems: 'center', gap: 12 }}>
              {showAvatarToggle && authUser?.avatar ? (
                <Image source={{ uri: resolveAvatar(authUser.avatar) }} style={{ width: 80, height: 80, borderRadius: 40 }} />
              ) : (
                <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' }}>
                  <Text style={{ color: '#fff', fontSize: 32, fontWeight: 'bold' }}>
                    {(displayNameInput[0] || 'U').toUpperCase()}
                  </Text>
                </View>
              )}
              <Text style={{ color: '#94a3b8', fontSize: 13 }}>Camera is off</Text>
            </View>
          )}
        </View>

        {/* Mic & Video Toggle Buttons */}
        <View style={{ flexDirection: 'row', gap: 16, marginBottom: 20 }}>
          <TouchableOpacity
            style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: muted ? '#ef4444' : '#334155', justifyContent: 'center', alignItems: 'center' }}
            onPress={toggleMute}
          >
            <MaterialIcons name={muted ? 'mic-off' : 'mic'} size={24} color="#fff" />
          </TouchableOpacity>

          <TouchableOpacity
            style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: videoOff ? '#ef4444' : '#334155', justifyContent: 'center', alignItems: 'center' }}
            onPress={toggleVideo}
          >
            <MaterialIcons name={videoOff ? 'videocam-off' : 'videocam'} size={24} color="#fff" />
          </TouchableOpacity>
        </View>

        {/* Display Name Input */}
        <View style={{ width: '100%', marginBottom: 16 }}>
          <Text style={{ color: '#94a3b8', fontSize: 13, marginBottom: 6, fontWeight: '600' }}>Your Display Name in Meeting</Text>
          <TextInput
            style={{ backgroundColor: '#1e293b', color: '#fff', padding: 14, borderRadius: 12, fontSize: 15, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }}
            value={displayNameInput}
            onChangeText={setDisplayNameInput}
            placeholder="Enter your name"
            placeholderTextColor="#64748b"
          />
        </View>

        {/* Profile Picture Visibility Switch */}
        <View style={{ width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#1e293b', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, marginBottom: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }}>
          <View style={{ flex: 1, marginRight: 10 }}>
            <Text style={{ color: '#fff', fontSize: 14, fontWeight: '600' }}>Show Profile Picture</Text>
            <Text style={{ color: '#64748b', fontSize: 11 }}>Visible to others when your camera is off</Text>
          </View>
          <Switch
            value={showAvatarToggle}
            onValueChange={setShowAvatarToggle}
            trackColor={{ true: '#3b82f6', false: '#334155' }}
            thumbColor="#fff"
          />
        </View>

        {/* Join Button */}
        <TouchableOpacity
          style={{ width: '100%', backgroundColor: '#3b82f6', paddingVertical: 16, borderRadius: 14, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8 }}
          onPress={handleJoinMeeting}
        >
          <MaterialIcons name="meeting-room" size={20} color="#fff" />
          <Text style={{ color: '#fff', fontSize: 16, fontWeight: 'bold' }}>Join Meeting Now</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  // Active Remote Participants list (excluding local user)
  const remoteParticipantsList = participants.filter(p => p.userId !== authUser?._id);

  return (
    <SafeAreaView style={s.root}>
      <StatusBar barStyle="light-content" />

      {/* Top Header */}
      <View style={s.header}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ color: '#fff', fontSize: 18, fontWeight: 'bold', flexShrink: 1 }} numberOfLines={1}>
            {meetingData?.name || 'Meeting Room'}
          </Text>
          {isLocked && (
            <View style={{ backgroundColor: 'rgba(239,68,68,0.2)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
              <Text style={{ color: '#ef4444', fontSize: 10, fontWeight: 'bold' }}>LOCKED</Text>
            </View>
          )}
          {isRecording && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(239,68,68,0.2)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#ef4444' }} />
              <Text style={{ color: '#ef4444', fontSize: 11, fontWeight: 'bold' }}>
                {Math.floor(recordingSeconds / 60).toString().padStart(2, '0')}:{(recordingSeconds % 60).toString().padStart(2, '0')}
              </Text>
            </View>
          )}
        </View>
        <TouchableOpacity style={s.headerBtn} onPress={toggleSpeaker}>
          <MaterialIcons name={isSpeakerOn ? 'volume-up' : 'volume-off'} size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      {/* Main Video & Participant Grid */}
      <View style={s.content}>
        {loading ? (
          <ActivityIndicator size="large" color="#3b82f6" />
        ) : showWhiteboard ? (
          <Whiteboard
            meetingId={id as string}
            participants={participants}
            onSessionEnded={() => setShowWhiteboard(false)}
          />
        ) : showChat ? (
          <View style={{ flex: 1, width: '100%' }}>
            <FlatList
              data={chatMessages}
              keyExtractor={(_, i) => i.toString()}
              contentContainerStyle={{ padding: 16, gap: 8 }}
              renderItem={({ item }) => (
                <View style={{ backgroundColor: '#1e293b', padding: 10, borderRadius: 12 }}>
                  <Text style={{ color: '#94a3b8', fontSize: 11, marginBottom: 2 }}>{item.userName || 'User'}</Text>
                  <Text style={{ color: '#fff', fontSize: 14 }}>{item.message || item.content}</Text>
                </View>
              )}
            />
            <View style={{ flexDirection: 'row', padding: 12, gap: 8, backgroundColor: '#1e293b' }}>
              <TextInput
                value={chatInput}
                onChangeText={setChatInput}
                placeholder="Type a message..."
                placeholderTextColor="#64748b"
                style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, color: '#fff', fontSize: 14 }}
                onSubmitEditing={sendChatMessage}
                returnKeyType="send"
              />
              <TouchableOpacity onPress={sendChatMessage} style={{ backgroundColor: '#3b82f6', padding: 10, borderRadius: 20 }}>
                <Feather name="send" size={20} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={{ flex: 1, width: '100%' }}>
            <ScrollView style={{ flex: 1, width: '100%' }} contentContainerStyle={s.videoGrid}>
              {remoteParticipantsList.length === 0 ? (
                <View style={{ flex: 1, width: '100%', justifyContent: 'center', alignItems: 'center', gap: 12, paddingVertical: 60 }}>
                  <MaterialIcons name="groups" size={64} color="#334155" />
                  <Text style={{ color: '#94a3b8', fontSize: 16, fontWeight: 'bold' }}>Waiting for others to join...</Text>
                </View>
              ) : (
                remoteParticipantsList.map((p) => {
                  const stream = remoteStreams[p.userId];
                  const hasVideo = stream && !p.isVideoOff && RTCView;
                  const avatarResolved = resolveAvatar(p.avatarUrl || p.user?.avatar);

                  return (
                    <View key={p.userId} style={s.videoWrap}>
                      {hasVideo ? (
                        <RTCView streamURL={stream.toURL()} style={s.video} objectFit="cover" />
                      ) : (
                        <View style={s.noVideo}>
                          {p.showAvatar !== false && avatarResolved ? (
                            <Image source={{ uri: avatarResolved }} style={{ width: 72, height: 72, borderRadius: 36 }} />
                          ) : (
                            <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' }}>
                              <Text style={{ color: '#fff', fontSize: 28, fontWeight: 'bold' }}>
                                {(p.displayName || p.user?.name || 'U')[0].toUpperCase()}
                              </Text>
                            </View>
                          )}
                        </View>
                      )}

                      {/* Invisible Audio Stream Receiver */}
                      {stream && !hasVideo && RTCView && (
                        <View style={{ width: 0, height: 0, overflow: 'hidden' }}>
                          <RTCView streamURL={stream.toURL()} style={{ width: 1, height: 1 }} />
                        </View>
                      )}

                      <View style={s.videoLabel}>
                        <Text style={{ color: '#fff', fontSize: 11, fontWeight: '600' }} numberOfLines={1}>
                          {p.displayName || p.user?.name || 'Participant'} {p.isMuted ? '🔇' : ''}
                        </Text>
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>

            {/* Draggable PIP Self Camera View */}
            <Animated.View
              style={[
                {
                  transform: pan.getTranslateTransform(),
                  position: 'absolute',
                  top: 80,
                  left: 20,
                  width: 120,
                  height: 160,
                  borderRadius: 16,
                  overflow: 'hidden',
                  zIndex: 9999,
                  elevation: 20,
                  backgroundColor: '#1e293b',
                  borderWidth: 2,
                  borderColor: 'rgba(255,255,255,0.3)',
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: 0.5,
                  shadowRadius: 8,
                },
              ]}
              {...panResponder.panHandlers}
            >
              {localStream && !videoOff && RTCView ? (
                <RTCView streamURL={localStream.toURL()} style={s.video} objectFit="cover" mirror />
              ) : (
                <View style={s.noVideo}>
                  {showAvatarToggle && authUser?.avatar ? (
                    <Image source={{ uri: resolveAvatar(authUser.avatar) }} style={{ width: 48, height: 48, borderRadius: 24 }} />
                  ) : (
                    <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' }}>
                      <Text style={{ color: '#fff', fontSize: 20, fontWeight: 'bold' }}>
                        {(displayNameInput[0] || 'Y').toUpperCase()}
                      </Text>
                    </View>
                  )}
                </View>
              )}
              <View style={s.videoLabel}>
                <Text style={{ color: '#fff', fontSize: 10, fontWeight: 'bold' }} numberOfLines={1}>
                  {displayNameInput} (You) {muted ? '🔇' : ''}
                </Text>
              </View>
            </Animated.View>
          </View>
        )}

        {/* Floating Reactions Overlay */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {activeReactions.map((r, i) => (
            <Text
              key={r.id}
              style={{
                position: 'absolute',
                bottom: 100 + i * 20,
                right: 20,
                fontSize: 40,
              }}
            >
              {r.emoji}
            </Text>
          ))}
        </View>
      </View>

      {/* Control Bar */}
      <View style={s.controls}>
        <TouchableOpacity style={[s.ctrlBtn, muted && s.ctrlBtnOff]} onPress={toggleMute}>
          <Feather name={muted ? 'mic-off' : 'mic'} size={22} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity style={[s.ctrlBtn, videoOff && s.ctrlBtnOff]} onPress={toggleVideo}>
          <Feather name={videoOff ? 'video-off' : 'video'} size={22} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity style={[s.ctrlBtn, handRaised && { backgroundColor: '#f59e0b' }]} onPress={toggleHandRaise}>
          <Text style={{ fontSize: 20 }}>✋</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.ctrlBtn} onPress={() => setShowMoreOptions(true)}>
          <Feather name="more-horizontal" size={22} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity style={s.leaveBtn} onPress={() => router.back()}>
          <Feather name="phone-off" size={24} color="#fff" />
        </TouchableOpacity>
      </View>

      {/* More Options Modal */}
      <Modal visible={showMoreOptions} animationType="slide" transparent onRequestClose={() => setShowMoreOptions(false)}>
        <TouchableOpacity style={s.modalBg} activeOpacity={1} onPress={() => setShowMoreOptions(false)}>
          <TouchableOpacity activeOpacity={1} style={s.modalContent}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>More Options</Text>
              <TouchableOpacity onPress={() => setShowMoreOptions(false)}>
                <Feather name="x" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
            <View style={s.gridMenu}>
              <TouchableOpacity style={s.gridItem} onPress={() => { setShowMoreOptions(false); setShowParticipantsModal(true); }}>
                <Feather name="users" size={28} color="#3b82f6" />
                <Text style={s.gridItemText}>Participants</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.gridItem} onPress={() => { setShowMoreOptions(false); setShowChat(!showChat); }}>
                <MaterialIcons name="chat" size={28} color="#10b981" />
                <Text style={s.gridItemText}>Chat</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.gridItem} onPress={() => { setShowMoreOptions(false); setShowWhiteboard(!showWhiteboard); }}>
                <MaterialIcons name="edit" size={28} color="#0ea5e9" />
                <Text style={s.gridItemText}>Whiteboard</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.gridItem} onPress={() => { setShowMoreOptions(false); setShowReactions(true); }}>
                <Feather name="smile" size={28} color="#eab308" />
                <Text style={s.gridItemText}>Reactions</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.gridItem} onPress={() => { setShowMoreOptions(false); setShowPolls(true); }}>
                <Feather name="bar-chart-2" size={28} color="#ec4899" />
                <Text style={s.gridItemText}>Polls</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.gridItem} onPress={() => { setShowMoreOptions(false); setShowQA(true); }}>
                <Feather name="help-circle" size={28} color="#a855f7" />
                <Text style={s.gridItemText}>Q&A</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.gridItem} onPress={() => { setShowMoreOptions(false); setShowBreakoutRooms(true); }}>
                <Feather name="grid" size={28} color="#f97316" />
                <Text style={s.gridItemText}>Breakout</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Participants & Host Controls Modal */}
      <Modal visible={showParticipantsModal} animationType="slide" transparent onRequestClose={() => setShowParticipantsModal(false)}>
        <TouchableOpacity style={s.modalBg} activeOpacity={1} onPress={() => setShowParticipantsModal(false)}>
          <TouchableOpacity activeOpacity={1} style={[s.modalContent, { height: '75%' }]}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Participants ({participants.length})</Text>
              <TouchableOpacity onPress={() => setShowParticipantsModal(false)}>
                <Feather name="x" size={24} color="#fff" />
              </TouchableOpacity>
            </View>

            {/* Host Controls Panel */}
            {isHost && (
              <View style={{ backgroundColor: '#0f172a', padding: 14, borderRadius: 14, marginBottom: 16, gap: 10 }}>
                <Text style={{ color: '#3b82f6', fontSize: 12, fontWeight: 'bold', textTransform: 'uppercase' }}>Host Controls</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <TouchableOpacity style={s.hostBtn} onPress={handleHostMuteAll}>
                    <MaterialIcons name="mic-off" size={16} color="#fff" />
                    <Text style={s.hostBtnText}>Mute All</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[s.hostBtn, isLocked && { backgroundColor: '#ef4444' }]} onPress={handleHostToggleLock}>
                    <MaterialIcons name={isLocked ? 'lock' : 'lock-open'} size={16} color="#fff" />
                    <Text style={s.hostBtnText}>{isLocked ? 'Unlock Meeting' : 'Lock Meeting'}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[s.hostBtn, { backgroundColor: '#ef4444' }]} onPress={handleHostEndMeeting}>
                    <MaterialIcons name="call-end" size={16} color="#fff" />
                    <Text style={s.hostBtnText}>End Meeting</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <ScrollView style={{ flex: 1 }}>
              {participants.map((p, i) => {
                const avatar = resolveAvatar(p.avatarUrl || p.user?.avatar);
                return (
                  <View key={p.userId || i} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.06)' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                      {avatar && p.showAvatar !== false ? (
                        <Image source={{ uri: avatar }} style={{ width: 40, height: 40, borderRadius: 20, marginRight: 12 }} />
                      ) : (
                        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                          <Text style={{ color: '#fff', fontWeight: 'bold' }}>{(p.displayName || 'U')[0].toUpperCase()}</Text>
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600' }} numberOfLines={1}>
                          {p.displayName || 'User'} {p.userId === authUser?._id ? '(You)' : ''}
                        </Text>
                        <Text style={{ color: '#94a3b8', fontSize: 12 }}>{p.role || 'Participant'}</Text>
                      </View>
                    </View>

                    {/* Participant Host Action Buttons */}
                    {isHost && p.userId !== authUser?._id && (
                      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                        <TouchableOpacity
                          style={{ padding: 6, backgroundColor: 'rgba(239,68,68,0.15)', borderRadius: 8 }}
                          onPress={() => handleHostKickParticipant(p.userId)}
                        >
                          <Feather name="user-minus" size={18} color="#ef4444" />
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              })}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Breakout Rooms Modal */}
      <Modal visible={showBreakoutRooms} animationType="slide" transparent onRequestClose={() => setShowBreakoutRooms(false)}>
        <TouchableOpacity style={s.modalBg} activeOpacity={1} onPress={() => setShowBreakoutRooms(false)}>
          <TouchableOpacity activeOpacity={1} style={[s.modalContent, { height: '70%' }]}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Breakout Rooms ({breakoutRooms.length})</Text>
              <TouchableOpacity onPress={() => setShowBreakoutRooms(false)}>
                <Feather name="x" size={24} color="#fff" />
              </TouchableOpacity>
            </View>

            {isHost && (
              <View style={{ backgroundColor: '#0f172a', padding: 14, borderRadius: 14, marginBottom: 16 }}>
                <Text style={{ color: '#fff', fontSize: 14, fontWeight: 'bold', marginBottom: 8 }}>Create Breakout Rooms</Text>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <TextInput
                    style={{ flex: 1, backgroundColor: '#1e293b', color: '#fff', padding: 10, borderRadius: 8, fontSize: 14 }}
                    value={breakoutCount}
                    onChangeText={setBreakoutCount}
                    keyboardType="number-pad"
                    placeholder="Number of rooms (e.g. 2)"
                    placeholderTextColor="#64748b"
                  />
                  <TouchableOpacity
                    style={{ backgroundColor: '#3b82f6', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 }}
                    onPress={() => {
                      const num = parseInt(breakoutCount) || 2;
                      const rooms = Array.from({ length: num }, (_, idx) => ({ id: `room_${idx + 1}`, name: `Breakout Room ${idx + 1}` }));
                      setBreakoutRooms(rooms);
                    }}
                  >
                    <Text style={{ color: '#fff', fontWeight: 'bold' }}>Create</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {breakoutRooms.length === 0 ? (
              <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                <MaterialIcons name="grid-view" size={44} color="#3b82f6" style={{ marginBottom: 12 }} />
                <Text style={{ color: '#94a3b8', fontSize: 15 }}>No breakout rooms created yet</Text>
              </View>
            ) : (
              <ScrollView style={{ flex: 1 }}>
                {breakoutRooms.map((room, idx) => (
                  <View key={room.id || idx} style={{ backgroundColor: '#0f172a', padding: 14, borderRadius: 12, marginBottom: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View>
                      <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 15 }}>{room.name || `Breakout Room ${idx + 1}`}</Text>
                    </View>
                    <TouchableOpacity
                      style={{ backgroundColor: '#3b82f6', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}
                      onPress={() => {
                        setActiveBreakoutRoom(room.id);
                        Alert.alert('Joined Room', `Joined ${room.name}`);
                      }}
                    >
                      <Text style={{ color: '#fff', fontSize: 13, fontWeight: 'bold' }}>Join Room</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Reactions Panel Modal */}
      <Modal visible={showReactions} animationType="slide" transparent onRequestClose={() => setShowReactions(false)}>
        <TouchableOpacity style={s.modalBg} activeOpacity={1} onPress={() => setShowReactions(false)}>
          <View style={[s.modalContent, { height: 'auto', paddingBottom: 40 }]}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>React</Text>
              <TouchableOpacity onPress={() => setShowReactions(false)}>
                <Feather name="x" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginVertical: 20 }}>
              {['👍', '❤️', '😂', '😮', '😢', '👏'].map(emoji => (
                <TouchableOpacity key={emoji} onPress={() => sendReaction(emoji)}>
                  <Text style={{ fontSize: 36 }}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Polls Modal */}
      <Modal visible={showPolls} animationType="slide" transparent onRequestClose={() => { setShowPolls(false); setShowCreatePoll(false); }}>
        <TouchableOpacity style={s.modalBg} activeOpacity={1} onPress={() => { setShowPolls(false); setShowCreatePoll(false); }}>
          <TouchableOpacity activeOpacity={1} style={[s.modalContent, { height: '75%' }]}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Polls</Text>
              <TouchableOpacity onPress={() => { setShowPolls(false); setShowCreatePoll(false); }}>
                <Feather name="x" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
              <Feather name="bar-chart-2" size={48} color="#ec4899" style={{ marginBottom: 16 }} />
              <Text style={{ color: '#94a3b8', fontSize: 16 }}>No active polls</Text>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Q&A Modal */}
      <Modal visible={showQA} animationType="slide" transparent onRequestClose={() => setShowQA(false)}>
        <TouchableOpacity style={s.modalBg} activeOpacity={1} onPress={() => setShowQA(false)}>
          <TouchableOpacity activeOpacity={1} style={[s.modalContent, { height: '75%' }]}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Q&A</Text>
              <TouchableOpacity onPress={() => setShowQA(false)}>
                <Feather name="x" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
              <Feather name="help-circle" size={48} color="#a855f7" style={{ marginBottom: 16 }} />
              <Text style={{ color: '#94a3b8', fontSize: 16 }}>No questions yet</Text>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingBottom: 12,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 36) + 14 : 54,
    backgroundColor: '#1e293b',
  },
  headerBtn: { backgroundColor: 'rgba(255,255,255,0.1)', padding: 8, borderRadius: 8 },
  content: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center' },
  videoGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 10, gap: 10, justifyContent: 'center', alignItems: 'flex-start' },
  videoWrap: { width: 160, height: 200, backgroundColor: '#1e293b', borderRadius: 16, overflow: 'hidden', position: 'relative' },
  video: { width: '100%', height: '100%' },
  noVideo: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#1e293b' },
  videoLabel: {
    position: 'absolute', bottom: 6, left: 6, right: 6,
    backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 8,
    paddingHorizontal: 6, paddingVertical: 3, alignItems: 'center',
  },
  controls: {
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    padding: 16, gap: 14, backgroundColor: '#1e293b',
  },
  ctrlBtn: {
    width: 50, height: 50, borderRadius: 25,
    backgroundColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center',
  },
  ctrlBtnOff: { backgroundColor: '#ef4444' },
  leaveBtn: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: '#ef4444', justifyContent: 'center', alignItems: 'center',
  },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#1e293b', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  modalTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  gridMenu: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 24 },
  gridItem: { width: '30%', alignItems: 'center', gap: 8 },
  gridItemText: { color: '#94a3b8', fontSize: 12, fontWeight: 'bold' },
  hostBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: '#334155', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10,
  },
  hostBtnText: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
});
