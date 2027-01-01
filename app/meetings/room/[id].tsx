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
import ModalWrapper from '../../../src/components/ui/ModalWrapper';
import { useUserProfileNavigation } from '../../../src/hooks/useUserProfileNavigation';
import { useTheme } from '../../../src/hooks/useTheme';
import { useToast } from '../../../src/context/ToastContext';
import { useAlert } from '../../../src/context/AlertContext';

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

import { ICE_SERVERS } from '../../../src/utils/webrtcHelper';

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

// ─── Draggable Participant Card Component ─────────────────────────────────────
function DraggableParticipantCard({
  participant,
  isMe,
  defaultPos,
  cardWidth,
  cardHeight,
  stream,
  hasVideo,
  RTCView,
  resolveAvatar,
}: {
  participant: MeetingParticipant;
  isMe: boolean;
  defaultPos: { x: number; y: number };
  cardWidth: number;
  cardHeight: number;
  stream: any;
  hasVideo: boolean;
  RTCView: any;
  resolveAvatar: (url?: string | null) => string | undefined;
}) {
  const pan = useRef(new Animated.ValueXY({ x: defaultPos.x, y: defaultPos.y })).current;

  useEffect(() => {
    pan.setValue({ x: defaultPos.x, y: defaultPos.y });
  }, [defaultPos.x, defaultPos.y]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        pan.setOffset({
          x: (pan.x as any)._value,
          y: (pan.y as any)._value,
        });
        pan.setValue({ x: 0, y: 0 });
      },
      onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], { useNativeDriver: false }),
      onPanResponderRelease: () => {
        pan.flattenOffset();
      },
    })
  ).current;

  const avatarResolved = resolveAvatar(participant.avatarUrl || participant.user?.avatar);

  return (
    <Animated.View
      style={{
        transform: pan.getTranslateTransform(),
        position: 'absolute',
        top: 0,
        left: 0,
        width: cardWidth,
        height: cardHeight,
        borderRadius: 16,
        overflow: 'hidden',
        zIndex: isMe ? 99 : 10,
        elevation: 8,
        backgroundColor: '#1e293b',
        borderWidth: isMe ? 2 : 1,
        borderColor: isMe ? '#3b82f6' : 'rgba(255,255,255,0.15)',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.4,
        shadowRadius: 6,
      }}
      {...panResponder.panHandlers}
    >
      {hasVideo && stream ? (
        <RTCView
          streamURL={stream.toURL()}
          style={{ width: '100%', height: '100%' }}
          objectFit="cover"
          mirror={isMe}
        />
      ) : (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#1e293b' }}>
          {participant.showAvatar !== false && avatarResolved ? (
            <Image
              source={{ uri: avatarResolved }}
              style={{
                width: Math.min(64, Math.floor(cardHeight * 0.45)),
                height: Math.min(64, Math.floor(cardHeight * 0.45)),
                borderRadius: Math.min(32, Math.floor(cardHeight * 0.225)),
              }}
            />
          ) : (
            <View
              style={{
                width: Math.min(64, Math.floor(cardHeight * 0.45)),
                height: Math.min(64, Math.floor(cardHeight * 0.45)),
                borderRadius: Math.min(32, Math.floor(cardHeight * 0.225)),
                backgroundColor: isMe ? '#3b82f6' : '#6366f1',
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <Text style={{ color: '#fff', fontSize: Math.min(24, Math.floor(cardHeight * 0.22)), fontWeight: 'bold' }}>
                {(participant.displayName || 'U')[0].toUpperCase()}
              </Text>
            </View>
          )}
        </View>
      )}

      {/* Invisible Audio Stream Receiver for remote streams */}
      {!isMe && stream && !hasVideo && RTCView && (
        <View style={{ width: 0, height: 0, overflow: 'hidden' }}>
          <RTCView streamURL={stream.toURL()} style={{ width: 1, height: 1 }} />
        </View>
      )}

      {/* Name and audio badge */}
      <View
        style={{
          position: 'absolute',
          bottom: 6,
          left: 6,
          right: 6,
          backgroundColor: 'rgba(0,0,0,0.65)',
          borderRadius: 8,
          paddingHorizontal: 8,
          paddingVertical: 4,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Text style={{ color: '#fff', fontSize: 11, fontWeight: '600', flex: 1 }} numberOfLines={1}>
          {participant.displayName} {isMe ? '(You)' : ''}
        </Text>
        {participant.isMuted && (
          <MaterialIcons name="mic-off" size={13} color="#ef4444" style={{ marginLeft: 4 }} />
        )}
      </View>
    </Animated.View>
  );
}

export default function MeetingRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { navigateToProfile } = useUserProfileNavigation();
  const { isDark, colors } = useTheme();
  const authUser = useSelector((state: RootState) => state.auth.user);
  const { showSuccess, showError, showInfo } = useToast();
  const { showConfirm } = useAlert();

  const handleNavigateToParticipantProfile = (p: MeetingParticipant) => {
    // Dismiss modal first to ensure clean back-stack return to active meeting room
    setShowParticipantsModal(false);

    // Resolve user object: prefer nested user with handle, fallback to verified userId
    const target = p.user?.handle
      ? { handle: p.user.handle, _id: p.userId || p.user?._id }
      : { _id: p.userId || p.user?._id, handle: p.user?.handle };

    // Navigate to root stack above the WebRTC call room
    navigateToProfile(target, { rootStack: true });
  };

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
  const [currentPage, setCurrentPage] = useState(0);
  const [showLeaveConfirmModal, setShowLeaveConfirmModal] = useState(false);

  // Audio / Speaker / Camera Toggles
  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [handRaised, setHandRaised] = useState(false);
  const [isLocked, setIsLocked] = useState(false);

  // In-Meeting Chat & Options State
  const [showChat, setShowChat] = useState(false);
  const [chatMessages, setChatMessages] = useState<{ id: string; sender: string; text: string; time: string }[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [showWhiteboard, setShowWhiteboard] = useState(false);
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
  const [breakoutBroadcastInput, setBreakoutBroadcastInput] = useState('');
  const [breakoutLoading, setBreakoutLoading] = useState(false);

  // Whiteboard Invite & Alias State
  const [whiteboardInvite, setWhiteboardInvite] = useState<{ invitedByName: string; allowAnonymousWhiteboard: boolean } | null>(null);
  const [showWhiteboardAliasModal, setShowWhiteboardAliasModal] = useState(false);
  const [whiteboardAliasInput, setWhiteboardAliasInput] = useState('');
  const [whiteboardAnonymous, setWhiteboardAnonymous] = useState(false);
  const [whiteboardDisplayAlias, setWhiteboardDisplayAlias] = useState('');
  const [allowAnonymousWhiteboard, setAllowAnonymousWhiteboard] = useState(false);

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

  const isHost = Boolean(
    (meetingData?.creator?._id && authUser?._id && meetingData.creator._id === authUser._id) ||
    (meetingData?.creator && authUser?._id && meetingData.creator === authUser._id) ||
    (meetingData?.host?._id && authUser?._id && meetingData.host._id === authUser._id) ||
    (meetingData?.host && authUser?._id && meetingData.host === authUser._id) ||
    participants.some(p => (p.userId === authUser?._id || p.user?._id === authUser?._id) && (p.role === 'host' || p.role === 'owner'))
  );

  const isCoHost = Boolean(
    (Array.isArray(meetingData?.coHosts) &&
      authUser?._id &&
      meetingData.coHosts.some((c: any) => String(c?._id || c) === String(authUser._id))) ||
    participants.some(
      p =>
        (p.userId === authUser?._id || p.user?._id === authUser?._id) &&
        (p.role === 'co-host' || p.role === 'cohost' || p.role === 'moderator')
    )
  );
  const isModerator = isHost || isCoHost;

  // Draggable PIP Coordinates
  const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
  const pan = useRef(new Animated.ValueXY()).current;
  const lastOffset = useRef({ x: 0, y: 0 });

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        pan.setOffset({
          x: (pan.x as any)._value,
          y: (pan.y as any)._value,
        });
      },
      onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], { useNativeDriver: false }),
      onPanResponderRelease: () => {
        pan.flattenOffset();
      },
    })
  ).current;

  // WebRTC Peer Connections map & Local stream ref
  const pcs = useRef<Record<string, any>>({});
  const iceCandidateQueues = useRef<Record<string, any[]>>({});
  const localStreamRef = useRef<any>(null);
  const joinedRef = useRef<boolean>(false);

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
      try {
        await Audio.requestPermissionsAsync();
      } catch {}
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
      const senders = typeof pc.getSenders === 'function' ? pc.getSenders() : [];
      stream.getTracks().forEach((track: any) => {
        const alreadyAdded = senders.some((s: any) => s.track && s.track.id === track.id);
        if (!alreadyAdded) {
          if (typeof pc.addTrack === 'function') {
            pc.addTrack(track, stream);
          }
        }
      });
    }

    pc.ontrack = (event: any) => {
      const incomingStream = (event.streams && event.streams[0]) ? event.streams[0] : null;
      const incomingTrack = event.track;

      setRemoteStreams(prev => {
        let currentStream = prev[targetUserId] || incomingStream;
        if (!currentStream && incomingTrack) {
          try {
            const MediaStream = require('react-native-webrtc').MediaStream;
            currentStream = new MediaStream([incomingTrack]);
          } catch (e) {}
        } else if (currentStream && incomingTrack && typeof currentStream.addTrack === 'function') {
          try {
            const existingTracks = typeof currentStream.getTracks === 'function' ? currentStream.getTracks() : [];
            if (!existingTracks.some((t: any) => t.id === incomingTrack.id)) {
              currentStream.addTrack(incomingTrack);
            }
          } catch (e) {}
        }
        return { ...prev, [targetUserId]: currentStream || incomingStream };
      });
    };

    pc.onicecandidate = (event: any) => {
      if (event.candidate) {
        socketClient.getSocket()?.emit('webrtc:signal', {
          targetUserId,
          signal: { type: 'candidate', candidate: event.candidate },
          channelId: id,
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
      showError('Not connected to server. Please try again.');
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
          if (typeof data.meeting?.allowAnonymousWhiteboard === 'boolean') {
            setAllowAnonymousWhiteboard(data.meeting.allowAnonymousWhiteboard);
          }
          if (Array.isArray(data.meeting?.breakoutRooms)) {
            setBreakoutRooms(data.meeting.breakoutRooms);
          }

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
                socket.emit('webrtc:signal', { targetUserId: p.userId, signal: offer, channelId: id });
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
              showInfo('The host muted all participants.');
            }
          } else if (data.userId) {
            setParticipants(prev => prev.map(p => p.userId === data.userId ? { ...p, ...data.updates } : p));
            if (data.userId === authUser?._id) {
              if (data.updates?.isMuted !== undefined) {
                localStreamRef.current?.getAudioTracks().forEach((t: any) => { t.enabled = !data.updates.isMuted; });
                setMuted(data.updates.isMuted);
                if (data.updates.isMuted) showInfo('The host muted your microphone.');
              }
              if (data.updates?.isVideoOff !== undefined) {
                localStreamRef.current?.getVideoTracks().forEach((t: any) => { t.enabled = !data.updates.isVideoOff; });
                setVideoOff(data.updates.isVideoOff);
                if (data.updates.isVideoOff) showInfo('The host turned off your camera.');
              }
            }
          }
        });

        socket.on('meeting:kicked', () => {
          showInfo('You were removed from the meeting by the host.');
          router.back();
        });

        socket.on('meeting:lock-toggled', (data: any) => {
          setIsLocked(!!data.isLocked);
          showInfo(data.isLocked ? 'The host locked the meeting.' : 'The host unlocked the meeting.');
        });

        socket.on('webrtc:signal', async (data: { fromUserId?: string; userId?: string; signal: any }) => {
          const senderId = data.fromUserId || data.userId;
          if (!stream || !senderId) return;
          let pc = pcs.current[senderId];
          if (!pc) pc = createPeerConnection(senderId, stream);

          const drainCandidates = async (targetId: string, peerConn: any) => {
            const queue = iceCandidateQueues.current[targetId] || [];
            if (queue.length > 0) {
              for (const cand of queue) {
                try { await peerConn.addIceCandidate(new RTCIceCandidate(cand)); } catch (e) {}
              }
              iceCandidateQueues.current[targetId] = [];
            }
          };

          if (data.signal.type === 'offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(data.signal));
            await drainCandidates(senderId, pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket.emit('webrtc:signal', { targetUserId: senderId, signal: answer, channelId: id });
          } else if (data.signal.type === 'answer') {
            await pc.setRemoteDescription(new RTCSessionDescription(data.signal));
            await drainCandidates(senderId, pc);
          } else if (data.signal.type === 'candidate') {
            if (!pc.remoteDescription) {
              if (!iceCandidateQueues.current[senderId]) iceCandidateQueues.current[senderId] = [];
              iceCandidateQueues.current[senderId].push(data.signal.candidate);
            } else {
              try { await pc.addIceCandidate(new RTCIceCandidate(data.signal.candidate)); } catch (e) {}
            }
          }
        });

        socket.on('meeting:chat-message', (msg: any) => {
          setChatMessages(prev => [...prev, msg]);
        });

        const handleWhiteboardInvite = (data: any) => {
          const targetMeetingId = data?.meetingId || data?._id;
          if (targetMeetingId && String(targetMeetingId) !== String(id)) {
            return;
          }
          const myId = String(authUser?._id || authUser?.id || '');
          if (Array.isArray(data?.invitedUsers) && data.invitedUsers.length > 0 && myId) {
            const isTargeted = data.invitedUsers.some((u: any) => String(u?._id || u?.id || u) === myId);
            if (!isTargeted) return;
          }
          const allowAnon = Boolean(data?.allowAnonymousWhiteboard ?? meetingData?.allowAnonymousWhiteboard);
          if (typeof data?.allowAnonymousWhiteboard === 'boolean') {
            setAllowAnonymousWhiteboard(data.allowAnonymousWhiteboard);
          }
          setWhiteboardAliasInput(displayNameInput || authUser?.name || 'User');
          setWhiteboardAnonymous(false);
          setWhiteboardInvite({
            invitedByName: data?.invitedBy?.name || data?.invitedByName || 'A meeting member',
            allowAnonymousWhiteboard: allowAnon,
          });
        };

        socket.on('whiteboard:invite', handleWhiteboardInvite);
        socket.on('whiteboard:invited', handleWhiteboardInvite);

        socket.on('whiteboard:permissions-updated', (data: any) => {
          if (typeof data?.allowAnonymousWhiteboard === 'boolean') {
            setAllowAnonymousWhiteboard(data.allowAnonymousWhiteboard);
          }
        });

        socket.on('tictactoe:winner-announced', (data: { winner: string; winType: string }) => {
          showSuccess(`🏆 Tic-Tac-Toe Winner: ${data.winner} (${data.winType})!`);
        });

        socket.on('meeting:breakout-rooms-updated', (data: any) => {
          const rooms = Array.isArray(data)
            ? data
            : (data?.rooms || data?.data?.rooms || data?.data?.breakoutRooms || data?.breakoutRooms || []);
          setBreakoutRooms(rooms);
        });

        socket.on('meeting:breakout-broadcast', (data: any) => {
          const msg = data?.message || data?.text || '';
          if (msg) {
            showInfo(`Breakout Broadcast: ${msg}`);
          }
        });

        socket.on('meeting:breakout-closed', (data?: { roomId?: string }) => {
          const closedRoomId = data?.roomId;
          if (closedRoomId && closedRoomId !== 'all') {
            setBreakoutRooms(prev => prev.filter(r => (r.id || r._id) !== closedRoomId));
            setActiveBreakoutRoom(prev => (prev === closedRoomId ? null : prev));
            showInfo('A breakout room has been closed.');
          } else {
            setBreakoutRooms([]);
            setActiveBreakoutRoom(null);
            showInfo('Breakout rooms have been closed.');
          }
        });

        socket.on('meeting:reaction', (data: { userId: string; emoji: string }) => {
          const reactionId = `react_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
          setActiveReactions(prev => [...prev, { id: reactionId, ...data }]);
          setTimeout(() => {
            setActiveReactions(prev => prev.filter(r => r.id !== reactionId));
          }, 3000);
        });

        socket.on('meeting:error', (err: any) => {
          showError(err.message || 'Something went wrong');
          setLoading(false);
        });

        socket.on('meeting:ended', () => {
          showInfo('The host has ended this meeting.');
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
        socket.off('whiteboard:invite');
        socket.off('whiteboard:invited');
        socket.off('whiteboard:permissions-updated');
        socket.off('tictactoe:winner-announced');
        socket.off('meeting:reaction');
        socket.off('meeting:breakout-rooms-updated');
        socket.off('meeting:breakout-broadcast');
        socket.off('meeting:breakout-closed');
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

  const toggleVideo = async () => {
    const newVideoOff = !videoOff;

    if (localStreamRef.current) {
      let videoTracks = typeof localStreamRef.current.getVideoTracks === 'function'
        ? localStreamRef.current.getVideoTracks()
        : [];

      // If turning video ON and no video track exists yet, acquire camera track dynamically
      if (!newVideoOff && videoTracks.length === 0 && mediaDevices) {
        try {
          const camStream = await mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user' } as any });
          const newTrack = camStream.getVideoTracks()[0];
          if (newTrack) {
            localStreamRef.current.addTrack(newTrack);
            videoTracks = [newTrack];
          }
        } catch (e) {
          console.warn('[MeetingRoom] Failed dynamically acquiring camera track:', e);
        }
      }

      videoTracks.forEach((t: any) => {
        t.enabled = !newVideoOff;
      });

      // Ensure video tracks are attached to all active peer connections & trigger renegotiation
      Object.entries(pcs.current).forEach(([targetUserId, pc]: [string, any]) => {
        if (!pc) return;
        const senders = typeof pc.getSenders === 'function' ? pc.getSenders() : [];
        videoTracks.forEach((vt: any) => {
          const alreadyAdded = senders.some((s: any) => s.track && s.track.id === vt.id);
          if (!alreadyAdded && typeof pc.addTrack === 'function') {
            try { pc.addTrack(vt, localStreamRef.current); } catch (e) {}
          }
        });
        if (!newVideoOff && typeof pc.createOffer === 'function') {
          pc.createOffer().then((offer: any) => {
            pc.setLocalDescription(offer);
            socketClient.getSocket()?.emit('webrtc:signal', { targetUserId, signal: offer, channelId: id });
          }).catch(() => {});
        }
      });
    }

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
    showInfo('Muted all participants.');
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

  // Breakout Rooms API & Socket Actions
  const fetchBreakoutRooms = async () => {
    try {
      const res = await axiosClient.get(ENDPOINTS.MEETINGS.BREAKOUT_ROOMS(id as string));
      const rooms = res.data?.rooms || res.data?.data?.rooms || res.data?.data?.breakoutRooms || [];
      setBreakoutRooms(rooms);
    } catch (e) {
      console.warn('[MeetingRoom] Failed to fetch breakout rooms:', e);
    }
  };

  useEffect(() => {
    if (id) {
      fetchBreakoutRooms();
    }
  }, [id]);

  useEffect(() => {
    if (showBreakoutRooms && id) {
      fetchBreakoutRooms();
    }
  }, [showBreakoutRooms, id]);

  const handleCreateBreakoutRooms = async () => {
    const num = Math.max(1, Math.min(20, parseInt(breakoutCount, 10) || 2));
    setBreakoutLoading(true);
    try {
      const res = await axiosClient.post(ENDPOINTS.MEETINGS.BREAKOUT_ROOMS(id as string), { numRooms: num });
      const rooms = res.data?.rooms || res.data?.data?.rooms || res.data?.data?.breakoutRooms || [];
      setBreakoutRooms(rooms);
      socketClient.getSocket()?.emit('meeting:breakout-rooms-updated', { meetingId: id, rooms });
      showSuccess(`Created ${rooms.length || num} breakout rooms`);
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Failed to create breakout rooms');
    } finally {
      setBreakoutLoading(false);
    }
  };

  const handleBroadcastBreakout = async () => {
    const msg = breakoutBroadcastInput.trim();
    if (!msg) return;
    setBreakoutLoading(true);
    try {
      await axiosClient.post(`${ENDPOINTS.MEETINGS.BREAKOUT_ROOMS(id as string)}/broadcast`, { message: msg });
      socketClient.getSocket()?.emit('meeting:breakout-broadcast', { meetingId: id, message: msg });
      setBreakoutBroadcastInput('');
      showSuccess('Broadcast sent to all breakout rooms');
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Failed to broadcast message');
    } finally {
      setBreakoutLoading(false);
    }
  };

  const handleCloseBreakoutRooms = async (roomId?: string) => {
    const targetRoomId = roomId || 'all';
    setBreakoutLoading(true);
    try {
      const res = await axiosClient.delete(`${ENDPOINTS.MEETINGS.BREAKOUT_ROOMS(id as string)}/${targetRoomId}`);
      const remainingRooms = res.data?.rooms || res.data?.data?.rooms || res.data?.data?.breakoutRooms;
      if (targetRoomId === 'all') {
        setBreakoutRooms([]);
        setActiveBreakoutRoom(null);
      } else if (Array.isArray(remainingRooms)) {
        setBreakoutRooms(remainingRooms);
        setActiveBreakoutRoom(prev => (prev === targetRoomId ? null : prev));
      } else {
        setBreakoutRooms(prev => prev.filter(r => (r.id || r._id) !== targetRoomId));
        setActiveBreakoutRoom(prev => (prev === targetRoomId ? null : prev));
      }
      socketClient.getSocket()?.emit('meeting:breakout-closed', { meetingId: id, roomId: targetRoomId });
      showInfo(targetRoomId === 'all' ? 'Breakout rooms closed' : 'Breakout room closed');
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Failed to close breakout rooms');
    } finally {
      setBreakoutLoading(false);
    }
  };

  const handleJoinBreakoutRoom = async (roomId: string, roomName: string) => {
    try {
      await axiosClient.post(`${ENDPOINTS.MEETINGS.BREAKOUT_ROOMS(id as string)}/${roomId}/join`);
      socketClient.getSocket()?.emit('meeting:join-breakout', { meetingId: id, roomId });
      setActiveBreakoutRoom(roomId);
      showSuccess(`Joined ${roomName}`);
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Failed to join breakout room');
    }
  };

  const handleLeaveBreakoutRoom = async (roomId: string) => {
    try {
      await axiosClient.post(`${ENDPOINTS.MEETINGS.BREAKOUT_ROOMS(id as string)}/${roomId}/leave`);
      socketClient.getSocket()?.emit('meeting:leave-breakout', { meetingId: id, roomId });
      setActiveBreakoutRoom(null);
      showInfo('Returned to main meeting room');
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Failed to leave breakout room');
    }
  };

  const handleOpenWhiteboard = () => {
    if (isModerator) {
      setWhiteboardDisplayAlias(displayNameInput || authUser?.name || 'User');
      setShowWhiteboard(true);
    } else {
      setWhiteboardAliasInput(whiteboardDisplayAlias || displayNameInput || authUser?.name || 'User');
      setWhiteboardAnonymous(false);
      setShowWhiteboardAliasModal(true);
    }
  };

  const handleConfirmWhiteboardJoin = (allowAnonFlag: boolean) => {
    const finalAlias =
      allowAnonFlag && whiteboardAnonymous
        ? 'Anonymous'
        : whiteboardAliasInput.trim() || displayNameInput || authUser?.name || 'User';
    setWhiteboardDisplayAlias(finalAlias);
    setWhiteboardInvite(null);
    setShowWhiteboardAliasModal(false);
    setShowWhiteboard(true);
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

  // Grid layout calculations for up to 8 members per page screen
  const containerWidth = SCREEN_WIDTH;
  const containerHeight = SCREEN_HEIGHT - 160;
  const cardWidth = Math.floor((containerWidth - 36) / 2);
  const cardHeight = Math.min(170, Math.floor((containerHeight - 50) / 4));

  const localParticipant: MeetingParticipant = {
    userId: authUser?._id || 'local_me',
    displayName: displayNameInput || authUser?.name || 'You',
    avatarUrl: authUser?.avatar || null,
    showAvatar: showAvatarToggle,
    role: isHost ? 'host' : isCoHost ? 'co-host' : 'participant',
    isMuted: muted,
    isVideoOff: videoOff,
  };

  const remoteParticipants = participants.filter(p => p.userId !== authUser?._id);
  const allMeetingParticipants = [localParticipant, ...remoteParticipants];
  const totalPages = Math.max(1, Math.ceil(allMeetingParticipants.length / 8));
  const pageParticipants = allMeetingParticipants.slice(currentPage * 8, (currentPage + 1) * 8);

  const handleLeavePress = () => {
    if (isHost) {
      setShowLeaveConfirmModal(true);
    } else {
      showConfirm({
        title: 'Leave Meeting',
        message: 'Are you sure you want to leave this meeting?',
        onConfirm: () => {
          socketClient.getSocket()?.emit('meeting:leave', { meetingId: id });
          axiosClient.post(ENDPOINTS.MEETINGS.LEAVE(id as string)).catch(() => {});
          router.back();
        },
      });
    }
  };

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
            isHost={isHost}
            isModerator={isModerator}
            displayAlias={whiteboardDisplayAlias || displayNameInput || authUser?.name || 'User'}
            isAnonymous={whiteboardAnonymous}
            allowAnonymousWhiteboard={allowAnonymousWhiteboard}
            onAllowAnonymousChange={setAllowAnonymousWhiteboard}
            onSessionEnded={() => setShowWhiteboard(false)}
          />
        ) : showChat ? (
          <View style={{ flex: 1, width: '100%' }}>
            <FlatList
              data={chatMessages}
              keyExtractor={(_, i) => i.toString()}
              contentContainerStyle={{ padding: 16, gap: 8 }}
              renderItem={({ item }: { item: any }) => (
                <View style={{ backgroundColor: '#1e293b', padding: 10, borderRadius: 12 }}>
                  <Text style={{ color: '#94a3b8', fontSize: 11, marginBottom: 2 }}>{item.userName || item.sender || 'User'}</Text>
                  <Text style={{ color: '#fff', fontSize: 14 }}>{item.text || item.message || item.content}</Text>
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
          <View style={{ flex: 1, width: '100%', position: 'relative' }}>
            {/* Pagination Controls if > 8 participants */}
            {totalPages > 1 && (
              <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 16, paddingVertical: 6, backgroundColor: 'rgba(0,0,0,0.3)', zIndex: 10000 }}>
                <TouchableOpacity
                  disabled={currentPage === 0}
                  onPress={() => setCurrentPage(p => Math.max(0, p - 1))}
                  style={{ opacity: currentPage === 0 ? 0.3 : 1, padding: 4 }}
                >
                  <Feather name="chevron-left" size={20} color="#fff" />
                </TouchableOpacity>
                <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: 'bold' }}>
                  Page {currentPage + 1} of {totalPages}
                </Text>
                <TouchableOpacity
                  disabled={currentPage >= totalPages - 1}
                  onPress={() => setCurrentPage(p => Math.min(totalPages - 1, p + 1))}
                  style={{ opacity: currentPage >= totalPages - 1 ? 0.3 : 1, padding: 4 }}
                >
                  <Feather name="chevron-right" size={20} color="#fff" />
                </TouchableOpacity>
              </View>
            )}

            {pageParticipants.map((p, idx) => {
              const col = idx % 2;
              const row = Math.floor(idx / 2);
              const defaultX = col === 0 ? 12 : Math.floor(containerWidth / 2) + 6;
              const defaultY = 12 + row * (cardHeight + 12);
              const isMe = p.userId === authUser?._id || p.userId === 'local_me';
              const stream = isMe ? localStream : remoteStreams[p.userId];
              const videoTracks = stream && typeof stream.getVideoTracks === 'function' ? stream.getVideoTracks() : [];
              const hasActiveTrack = videoTracks.length > 0 && videoTracks.some((t: any) => t.enabled && t.readyState !== 'ended');
              const hasVideo = stream && (isMe ? !videoOff : !p.isVideoOff) && hasActiveTrack && RTCView;

              return (
                <DraggableParticipantCard
                  key={`${p.userId}_page${currentPage}_${idx}`}
                  participant={p}
                  isMe={isMe}
                  defaultPos={{ x: defaultX, y: defaultY }}
                  cardWidth={cardWidth}
                  cardHeight={cardHeight}
                  stream={stream}
                  hasVideo={!!hasVideo}
                  RTCView={RTCView}
                  resolveAvatar={resolveAvatar}
                />
              );
            })}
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
        <TouchableOpacity style={s.leaveBtn} onPress={handleLeavePress}>
          <Feather name="phone-off" size={24} color="#fff" />
        </TouchableOpacity>
      </View>

      {/* More Options Modal */}
      <ModalWrapper visible={showMoreOptions} title="More Options" onClose={() => setShowMoreOptions(false)}>
        <View style={s.gridMenu}>
          <TouchableOpacity style={s.gridItem} onPress={() => { setShowMoreOptions(false); setShowParticipantsModal(true); }}>
            <Feather name="users" size={28} color="#3b82f6" />
            <Text style={s.gridItemText}>Participants</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.gridItem} onPress={() => { setShowMoreOptions(false); setShowChat(!showChat); }}>
            <MaterialIcons name="chat" size={28} color="#10b981" />
            <Text style={s.gridItemText}>Chat</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.gridItem} onPress={() => { setShowMoreOptions(false); if (showWhiteboard) { setShowWhiteboard(false); } else { handleOpenWhiteboard(); } }}>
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
          <TouchableOpacity style={s.gridItem} onPress={() => { setShowMoreOptions(false); fetchBreakoutRooms(); setShowBreakoutRooms(true); }}>
            <Feather name="grid" size={28} color="#f97316" />
            <Text style={s.gridItemText}>Breakout</Text>
          </TouchableOpacity>
        </View>
      </ModalWrapper>

      {/* Participants & Host Controls Modal */}
      <ModalWrapper visible={showParticipantsModal} title={`Participants (${participants.length})`} onClose={() => setShowParticipantsModal(false)} maxModalHeight="75%">
        {/* Host / Co-Host Moderator Controls Panel */}
        {isModerator && (
          <View style={{ backgroundColor: '#0f172a', padding: 14, borderRadius: 14, marginBottom: 16, gap: 10 }}>
            <Text style={{ color: '#3b82f6', fontSize: 12, fontWeight: 'bold', textTransform: 'uppercase' }}>
              {isHost ? 'Host Controls' : 'Co-Host Moderator Controls'}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <TouchableOpacity style={s.hostBtn} onPress={handleHostMuteAll}>
                <MaterialIcons name="mic-off" size={16} color="#fff" />
                <Text style={s.hostBtnText}>Mute All</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.hostBtn, isLocked && { backgroundColor: '#ef4444' }]} onPress={handleHostToggleLock}>
                <MaterialIcons name={isLocked ? 'lock' : 'lock-open'} size={16} color="#fff" />
                <Text style={s.hostBtnText}>{isLocked ? 'Unlock Meeting' : 'Lock Meeting'}</Text>
              </TouchableOpacity>
              {isHost && (
                <TouchableOpacity style={[s.hostBtn, { backgroundColor: '#ef4444' }]} onPress={handleHostEndMeeting}>
                  <MaterialIcons name="call-end" size={16} color="#fff" />
                  <Text style={s.hostBtnText}>End Meeting</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={true}>
          {participants.map((p, i) => {
            const avatar = resolveAvatar(p.avatarUrl || p.user?.avatar);
            return (
              <View key={p.userId || i} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.06)' }}>
                <TouchableOpacity
                  style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}
                  onPress={() => handleNavigateToParticipantProfile(p)}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${p.displayName || 'user'}'s profile`}
                  activeOpacity={0.7}
                >
                  {avatar && p.showAvatar !== false ? (
                    <Image source={{ uri: avatar }} style={{ width: 40, height: 40, borderRadius: 20, marginRight: 12 }} />
                  ) : (
                    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                      <Text style={{ color: '#fff', fontWeight: 'bold' }}>{(p.displayName || 'U')[0].toUpperCase()}</Text>
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>
                      {p.displayName || 'User'} {p.userId === authUser?._id ? '(You)' : ''}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>{p.role || 'Participant'}</Text>
                  </View>
                </TouchableOpacity>

                {/* Participant Moderator Action Buttons */}
                {isModerator && p.userId !== authUser?._id && (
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
      </ModalWrapper>

      {/* Breakout Rooms Modal */}
      <ModalWrapper visible={showBreakoutRooms} title={`Breakout Rooms (${breakoutRooms.length})`} onClose={() => setShowBreakoutRooms(false)} maxModalHeight="75%">
        {isModerator && (
          <View style={{ backgroundColor: '#0f172a', padding: 14, borderRadius: 14, marginBottom: 16, gap: 10 }}>
            <Text style={{ color: '#fff', fontSize: 14, fontWeight: 'bold' }}>Create Breakout Rooms</Text>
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
                style={{ backgroundColor: '#3b82f6', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8, opacity: breakoutLoading ? 0.6 : 1 }}
                disabled={breakoutLoading}
                onPress={handleCreateBreakoutRooms}
              >
                <Text style={{ color: '#fff', fontWeight: 'bold' }}>Create</Text>
              </TouchableOpacity>
            </View>

            {breakoutRooms.length > 0 && (
              <>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 4 }}>
                  <TextInput
                    style={{ flex: 1, backgroundColor: '#1e293b', color: '#fff', padding: 10, borderRadius: 8, fontSize: 13 }}
                    value={breakoutBroadcastInput}
                    onChangeText={setBreakoutBroadcastInput}
                    placeholder="Broadcast message to all rooms..."
                    placeholderTextColor="#64748b"
                  />
                  <TouchableOpacity
                    style={{ backgroundColor: '#10b981', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, opacity: breakoutLoading ? 0.6 : 1 }}
                    disabled={breakoutLoading || !breakoutBroadcastInput.trim()}
                    onPress={handleBroadcastBreakout}
                  >
                    <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 13 }}>Send</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={{ backgroundColor: '#ef4444', paddingVertical: 10, borderRadius: 8, alignItems: 'center', marginTop: 2, opacity: breakoutLoading ? 0.6 : 1 }}
                  disabled={breakoutLoading}
                  onPress={() => handleCloseBreakoutRooms()}
                >
                  <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 13 }}>Close All Breakout Rooms</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        )}

        {breakoutRooms.length === 0 ? (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 24 }}>
            <MaterialIcons name="grid-view" size={44} color="#3b82f6" style={{ marginBottom: 12 }} />
            <Text style={{ color: '#94a3b8', fontSize: 15 }}>No breakout rooms created yet</Text>
          </View>
        ) : (
          <ScrollView style={{ flex: 1 }}>
            {breakoutRooms.map((room, idx) => {
              const roomId = room.id || room._id || `room_${idx + 1}`;
              const roomName = room.name || `Breakout Room ${idx + 1}`;
              const isJoinedRoom = activeBreakoutRoom === roomId;
              return (
                <View key={roomId} style={{ backgroundColor: '#0f172a', padding: 14, borderRadius: 12, marginBottom: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 15 }}>{roomName}</Text>
                    <Text style={{ color: '#94a3b8', fontSize: 12, marginTop: 2 }}>
                      {Array.isArray(room.participants) ? `${room.participants.length} participant(s)` : 'Open room'}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    {isJoinedRoom ? (
                      <TouchableOpacity
                        style={{ backgroundColor: '#f59e0b', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}
                        onPress={() => handleLeaveBreakoutRoom(roomId)}
                      >
                        <Text style={{ color: '#fff', fontSize: 13, fontWeight: 'bold' }}>Leave</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={{ backgroundColor: '#3b82f6', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}
                        onPress={() => handleJoinBreakoutRoom(roomId, roomName)}
                      >
                        <Text style={{ color: '#fff', fontSize: 13, fontWeight: 'bold' }}>Join Room</Text>
                      </TouchableOpacity>
                    )}
                    {isModerator && (
                      <TouchableOpacity
                        style={{ backgroundColor: 'rgba(239,68,68,0.2)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 }}
                        onPress={() => handleCloseBreakoutRooms(roomId)}
                      >
                        <Feather name="trash-2" size={14} color="#ef4444" />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            })}
          </ScrollView>
        )}
      </ModalWrapper>

      {/* Whiteboard Invite Accept / Decline & Alias Modal */}
      <ModalWrapper
        visible={Boolean(whiteboardInvite) || showWhiteboardAliasModal}
        title={whiteboardInvite ? 'Whiteboard Invitation' : 'Join Whiteboard'}
        onClose={() => {
          setWhiteboardInvite(null);
          setShowWhiteboardAliasModal(false);
        }}
      >
        <View style={{ paddingVertical: 8, gap: 14 }}>
          <Text style={{ color: '#cbd5e1', fontSize: 14 }}>
            {whiteboardInvite
              ? `${whiteboardInvite.invitedByName} invited you to collaborate on the Whiteboard.`
              : 'Choose how your name appears on whiteboard strokes.'}
          </Text>

          <View style={{ gap: 6 }}>
            <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: '600' }}>Display Name / Alias</Text>
            <TextInput
              style={{
                backgroundColor: '#0f172a',
                color: '#fff',
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderRadius: 10,
                fontSize: 14,
                opacity: whiteboardAnonymous ? 0.5 : 1,
              }}
              value={whiteboardAliasInput}
              onChangeText={setWhiteboardAliasInput}
              editable={!whiteboardAnonymous}
              placeholder="Enter your name or alias"
              placeholderTextColor="#64748b"
            />
          </View>

          {(whiteboardInvite?.allowAnonymousWhiteboard || allowAnonymousWhiteboard || meetingData?.allowAnonymousWhiteboard) && (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#0f172a', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10 }}>
              <Text style={{ color: '#e2e8f0', fontSize: 14, fontWeight: '600' }}>Join as Anonymous</Text>
              <Switch
                value={whiteboardAnonymous}
                onValueChange={setWhiteboardAnonymous}
                trackColor={{ false: '#334155', true: '#3b82f6' }}
                thumbColor="#fff"
              />
            </View>
          )}

          <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
            <TouchableOpacity
              style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.08)', paddingVertical: 12, borderRadius: 10, alignItems: 'center' }}
              onPress={() => {
                setWhiteboardInvite(null);
                setShowWhiteboardAliasModal(false);
              }}
            >
              <Text style={{ color: '#cbd5e1', fontSize: 14, fontWeight: '600' }}>
                {whiteboardInvite ? 'Decline' : 'Cancel'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={{ flex: 1, backgroundColor: '#3b82f6', paddingVertical: 12, borderRadius: 10, alignItems: 'center' }}
              onPress={() =>
                handleConfirmWhiteboardJoin(
                  Boolean(whiteboardInvite?.allowAnonymousWhiteboard || allowAnonymousWhiteboard || meetingData?.allowAnonymousWhiteboard)
                )
              }
            >
              <Text style={{ color: '#fff', fontSize: 14, fontWeight: 'bold' }}>
                {whiteboardInvite ? 'Accept & Join' : 'Join Whiteboard'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </ModalWrapper>

      {/* Reactions Panel Modal */}
      <ModalWrapper visible={showReactions} title="React" onClose={() => setShowReactions(false)}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginVertical: 20 }}>
          {['👍', '❤️', '😂', '😮', '😢', '👏'].map(emoji => (
            <TouchableOpacity key={emoji} onPress={() => sendReaction(emoji)}>
              <Text style={{ fontSize: 36 }}>{emoji}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ModalWrapper>

      {/* Polls Modal */}
      <ModalWrapper visible={showPolls} title="Polls" onClose={() => { setShowPolls(false); setShowCreatePoll(false); }} maxModalHeight="75%">
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 30 }}>
          <Feather name="bar-chart-2" size={48} color="#ec4899" style={{ marginBottom: 16 }} />
          <Text style={{ color: '#94a3b8', fontSize: 16 }}>No active polls</Text>
        </View>
      </ModalWrapper>

      {/* Q&A Modal */}
      <ModalWrapper visible={showQA} title="Q&A" onClose={() => setShowQA(false)} maxModalHeight="75%">
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 30 }}>
          <Feather name="help-circle" size={48} color="#a855f7" style={{ marginBottom: 16 }} />
          <Text style={{ color: '#94a3b8', fontSize: 16 }}>No questions yet</Text>
        </View>
      </ModalWrapper>

      {/* Host Leave / End Modal */}
      <ModalWrapper
        visible={showLeaveConfirmModal}
        title="Leave or End Meeting"
        onClose={() => setShowLeaveConfirmModal(false)}
      >
        <View style={{ paddingVertical: 10, gap: 14 }}>
          <Text style={{ color: '#94a3b8', fontSize: 14, textAlign: 'center', marginBottom: 4 }}>
            You are the host of this meeting. What would you like to do?
          </Text>

          <TouchableOpacity
            style={{
              backgroundColor: '#3b82f6',
              paddingVertical: 14,
              borderRadius: 12,
              alignItems: 'center',
            }}
            onPress={() => {
              setShowLeaveConfirmModal(false);
              socketClient.getSocket()?.emit('meeting:leave', { meetingId: id });
              axiosClient.post(ENDPOINTS.MEETINGS.LEAVE(id as string)).catch(() => {});
              router.back();
            }}
          >
            <Text style={{ color: '#fff', fontSize: 15, fontWeight: 'bold' }}>
              Leave Meeting (Individually)
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={{
              backgroundColor: '#ef4444',
              paddingVertical: 14,
              borderRadius: 12,
              alignItems: 'center',
            }}
            onPress={() => {
              setShowLeaveConfirmModal(false);
              handleHostEndMeeting();
            }}
          >
            <Text style={{ color: '#fff', fontSize: 15, fontWeight: 'bold' }}>
              End Meeting for All
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={{
              backgroundColor: 'rgba(255,255,255,0.08)',
              paddingVertical: 12,
              borderRadius: 12,
              alignItems: 'center',
              marginTop: 4,
            }}
            onPress={() => setShowLeaveConfirmModal(false)}
          >
            <Text style={{ color: '#94a3b8', fontSize: 14, fontWeight: '600' }}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </ModalWrapper>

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
