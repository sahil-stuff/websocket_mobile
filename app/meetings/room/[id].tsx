import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, TextInput, StyleSheet, TouchableOpacity, SafeAreaView, ActivityIndicator, Alert, ScrollView, FlatList, Modal, Platform, PermissionsAndroid, PanResponder, Animated, StatusBar, Dimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialIcons, Feather } from '@expo/vector-icons';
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
import { useSelector } from 'react-redux';
import { socketClient } from '../../../src/core/socket/socketClient';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';
import { RootState } from '../../../src/store';
import Whiteboard from '../../../src/components/meetings/Whiteboard';

const ICE_SERVERS = { 
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ] 
};

export default function MeetingRoomScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const authUser = useSelector((state: RootState) => state.auth.user);
  
  const [hasJoined, setHasJoined] = useState(false);
  const [displayNameInput, setDisplayNameInput] = useState(authUser?.name || 'User');
  const [localStream, setLocalStream] = useState<any>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, any>>({});
  const [meetingData, setMeetingData] = useState<any>(null);
  const [participants, setParticipants] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [showWhiteboard, setShowWhiteboard] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [chatMessages, setChatMessages] = useState<any[]>([]);
  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [showPolls, setShowPolls] = useState(false);
  const [showQA, setShowQA] = useState(false);
  const [showBreakoutRooms, setShowBreakoutRooms] = useState(false);
  const [breakoutRooms, setBreakoutRooms] = useState<any[]>([]);
  const [breakoutCount, setBreakoutCount] = useState('2');
  const [activeBreakoutRoom, setActiveBreakoutRoom] = useState<string | null>(null);
  const [showParticipants, setShowParticipants] = useState(false);
  const [activeReactions, setActiveReactions] = useState<{id: string, emoji: string, userId: string}[]>([]);

  // Polls
  const [polls, setPolls] = useState<any[]>([]);
  const [showCreatePoll, setShowCreatePoll] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  // Q&A
  const [questions, setQuestions] = useState<any[]>([]);
  const [qaInput, setQaInput] = useState('');
  // Recording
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

  const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
  const pan = useRef(new Animated.ValueXY()).current;
  const lastOffset = useRef({ x: 0, y: 0 });

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        pan.setOffset({
          x: lastOffset.current.x,
          y: lastOffset.current.y,
        });
        pan.setValue({ x: 0, y: 0 });
      },
      onPanResponderMove: (_, gestureState) => {
        const currentX = lastOffset.current.x + gestureState.dx;
        const currentY = lastOffset.current.y + gestureState.dy;

        // Clamped boundary box:
        // Top limit: 0 (directly below top header)
        // Bottom limit: SCREEN_HEIGHT - 380 (directly above bottom buttons bar)
        // Left limit: 0
        // Right limit: SCREEN_WIDTH - 160
        const clampedX = Math.max(0, Math.min(currentX, SCREEN_WIDTH - 160));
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

  const pcs = useRef<Record<string, RTCPeerConnection>>({});
  const localStreamRef = useRef<any>(null);

  const joinedRef = useRef(false); // true only after meeting:joined received

  const createPeerConnection = (targetUserId: string, stream: any) => {
    if (!RTCPeerConnection) return null;
    const pc = new RTCPeerConnection(ICE_SERVERS);
    pcs.current[targetUserId] = pc;

    stream.getTracks().forEach((track: any) => pc.addTrack(track, stream));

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

  useEffect(() => {
    let stream: any;
    const socket = socketClient.getSocket();

    if (!socket) {
      Alert.alert('Error', 'Not connected to server. Please try again.');
      setLoading(false);
      return;
    }

    const init = async () => {
      try {
        // REST join (best effort)
        await axiosClient.post(ENDPOINTS.MEETINGS.JOIN(id as string)).catch(() => {});

        // Explicitly request Android Camera & Audio permissions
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
            // No media at all — continue without stream
          }
        }

        if (stream) {
          setLocalStream(stream);
          localStreamRef.current = stream;
        }

        // Register all listeners BEFORE emitting join to avoid race condition, but AFTER stream is acquired
        socket.on('meeting:joined', (data: any) => {
          joinedRef.current = true;
          setMeetingData(data.meeting);
          setParticipants(data.participants || []);
          setLoading(false);
          (data.participants || []).forEach((p: any) => {
            if (p.userId === authUser?._id || !stream) return;
            const pc = createPeerConnection(p.userId, stream);
            pc.createOffer().then((offer: any) => {
              pc.setLocalDescription(offer);
              socket.emit('webrtc:signal', { targetUserId: p.userId, signal: offer });
            });
          });
        });

        socket.on('meeting:user-joined', (data: any) => {
          setParticipants(prev => [...prev.filter(p => p.userId !== data.userId), data]);
          if (!pcs.current[data.userId] && stream) createPeerConnection(data.userId, stream);
        });

        socket.on('meeting:user-left', (data: any) => {
          setParticipants(prev => prev.filter(p => p.userId !== data.userId));
          setRemoteStreams(prev => { const n = { ...prev }; delete n[data.userId]; return n; });
          pcs.current[data.userId]?.close();
          delete pcs.current[data.userId];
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
            await pc.addIceCandidate(new RTCIceCandidate(data.signal.candidate));
          }
        });

        socket.on('meeting:chat-message', (msg: any) => {
          setChatMessages(prev => [...prev, msg]);
        });

        socket.on('meeting:reaction', (data: { userId: string, emoji: string }) => {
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

        // Breakout Rooms
        socket.on('breakout:rooms-created', (rooms: any[]) => {
          setBreakoutRooms(rooms);
        });
        
        socket.on('breakout:participant-joined', (data: { roomId: string, participantId: string }) => {
          setBreakoutRooms(prev => prev.map(room => {
            if (room.id === data.roomId) {
              const p = participants.find(p => p.userId === data.participantId);
              if (p && !room.participants.some((x: any) => x.userId === data.participantId)) {
                return { ...room, participants: [...room.participants, p] };
              }
            }
            return room;
          }));
        });

        // Prepared socket listeners - meeting:join will be emitted when user confirms in Pre-Join screen
      } catch (err: any) {
        console.error('Meeting init error', err);
        setLoading(false);
      }
    };

    init();

    return () => {
      stream?.getTracks?.().forEach((t: any) => t.stop?.());
      localStreamRef.current?.getTracks?.().forEach((t: any) => t.stop?.());
      stream?.release?.();
      localStreamRef.current?.release?.();
      Object.values(pcs.current).forEach((pc: any) => pc.close());
      pcs.current = {};
      if (socket) {
        socket.off('meeting:joined');
        socket.off('meeting:user-joined');
        socket.off('meeting:user-left');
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
        // Only leave if we actually joined — prevents deleting meeting on loading-screen back navigations
        if (joinedRef.current) {
          socket.emit('meeting:leave', { meetingId: id });
          axiosClient.post(ENDPOINTS.MEETINGS.LEAVE(id as string)).catch(() => {});
        }
      }
    };
  }, [id]);

  const handleJoinMeeting = () => {
    setLoading(true);
    setHasJoined(true);
    const socket = socketClient.getSocket();
    if (socket) {
      socket.emit('meeting:join', { meetingId: id, displayName: displayNameInput.trim() || authUser?.name || 'User' });
    }
  };

  const handleCreateBreakoutRoomsSubmit = async () => {
    const numRooms = parseInt(breakoutCount) || 2;
    try {
      const generatedRooms = Array.from({ length: numRooms }, (_, idx) => ({
        id: `breakout-${Date.now()}-${idx + 1}`,
        name: `Breakout Room ${idx + 1}`,
        participants: []
      }));
      setBreakoutRooms(generatedRooms);

      await axiosClient.post(ENDPOINTS.MEETINGS.BREAKOUT_ROOMS(id as string), { count: numRooms, rooms: generatedRooms }).catch(() => {});
      const socket = socketClient.getSocket();
      socket?.emit('breakout:create', { meetingId: id, roomsCount: numRooms, rooms: generatedRooms });
      Alert.alert('Success', `Created ${numRooms} breakout rooms`);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to create breakout rooms');
    }
  };

  const handleCreatePollSubmit = async () => {
    if (!pollQuestion.trim()) {
      Alert.alert('Error', 'Please enter a poll question');
      return;
    }
    const validOptions = pollOptions.filter(o => o.trim().length > 0);
    if (validOptions.length < 2) {
      Alert.alert('Error', 'Please enter at least 2 options');
      return;
    }
    try {
      const payload = { meetingId: id, question: pollQuestion, options: validOptions };
      const socket = socketClient.getSocket();
      socket?.emit('meeting:create-poll', payload);
      await axiosClient.post('/polls', payload).catch(() => {});
      setPollQuestion('');
      setPollOptions(['', '']);
      setShowCreatePoll(false);
      Alert.alert('Success', 'Poll published!');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to publish poll');
    }
  };

  const handleSendChatMessage = () => {
    if (!chatInput.trim()) return;
    const msg = {
      meetingId: id,
      message: chatInput.trim(),
      userName: authUser?.name || 'User',
      userId: authUser?._id,
      timestamp: new Date().toISOString()
    };
    const socket = socketClient.getSocket();
    socket?.emit('meeting:chat-message', msg);
    setChatMessages(prev => [...prev, msg]);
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

  const [isScreenSharing, setIsScreenSharing] = useState(false);

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      // Revert to camera
      try {
        const stream = await mediaDevices.getUserMedia({ audio: true, video: { facingMode: 'user' } as any });
        setLocalStream(stream);
        localStreamRef.current = stream;
        
        // Update tracks in RTCPeerConnections (simplified replacing logic)
        Object.values(pcs.current).forEach(pc => {
          const senders = pc.getSenders();
          const videoSender = senders.find((s: any) => s.track?.kind === 'video');
          if (videoSender) videoSender.replaceTrack(stream.getVideoTracks()[0]);
        });
        setIsScreenSharing(false);
      } catch (e) {
        Alert.alert('Error', 'Could not access camera');
      }
    } else {
      // Start Screen Share
      try {
        const stream = await (mediaDevices as any).getDisplayMedia({ video: true });
        setLocalStream(stream);
        localStreamRef.current = stream;
        
        Object.values(pcs.current).forEach(pc => {
          const senders = pc.getSenders();
          const videoSender = senders.find((s: any) => s.track?.kind === 'video');
          if (videoSender) videoSender.replaceTrack(stream.getVideoTracks()[0]);
        });
        setIsScreenSharing(true);
      } catch (e) {
        Alert.alert('Screen Share Unsupported', 'Screen sharing requires a native Android/iOS build. It is not supported inside the "Expo Go" development app.');
      }
    }
  };

  const toggleMute = () => {
    localStreamRef.current?.getAudioTracks().forEach((t: any) => { t.enabled = !t.enabled; });
    const newMuted = !muted;
    setMuted(newMuted);
    socketClient.getSocket()?.emit('meeting:participant-update', { meetingId: id, isMuted: newMuted });
  };

  const toggleVideo = () => {
    localStreamRef.current?.getVideoTracks().forEach((t: any) => { t.enabled = !t.enabled; });
    setVideoOff(!videoOff);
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

  const sendChatMessage = () => {
    if (!chatInput.trim()) return;
    socketClient.getSocket()?.emit('meeting:chat-message', { meetingId: id, content: chatInput.trim() });
    setChatInput('');
  };

  const handleLeave = () => {
    router.back();
  };

  const createPoll = () => {
    const validOptions = pollOptions.filter(o => o.trim());
    if (!pollQuestion.trim() || validOptions.length < 2) return;
    socketClient.getSocket()?.emit('meeting:create-poll', { meetingId: id, question: pollQuestion.trim(), options: validOptions.map(t => ({ text: t, votes: 0 })) });
    setPollQuestion('');
    setPollOptions(['', '']);
    setShowCreatePoll(false);
  };

  const votePoll = (pollId: string, optionIndex: number) => {
    socketClient.getSocket()?.emit('meeting:vote-poll', { meetingId: id, pollId, optionIndex });
    setPolls(prev => prev.map(p => {
      if (p._id === pollId || p.id === pollId) {
        const newOptions = [...(p.options || [])];
        if (newOptions[optionIndex]) {
          newOptions[optionIndex] = { ...newOptions[optionIndex], votes: (newOptions[optionIndex].votes || 0) + 1 };
        }
        return { ...p, options: newOptions };
      }
      return p;
    }));
  };

  const submitQuestion = () => {
    if (!qaInput.trim()) return;
    socketClient.getSocket()?.emit('meeting:ask-question', { meetingId: id, content: qaInput.trim(), anonymous: false });
    setQaInput('');
  };

  const upvoteQuestion = (questionId: string) => {
    socketClient.getSocket()?.emit('meeting:upvote-question', { meetingId: id, questionId });
  };

  const toggleRecording = () => {
    if (isRecording) {
      socketClient.getSocket()?.emit('meeting:stop-recording', { meetingId: id });
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      setIsRecording(false);
      setRecordingSeconds(0);
    } else {
      socketClient.getSocket()?.emit('meeting:start-recording', { meetingId: id });
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => setRecordingSeconds(s => s + 1), 1000);
    }
  };

  if (!hasJoined) {
    return (
      <SafeAreaView style={[s.root, { justifyContent: 'center', alignItems: 'center', padding: 20 }]}>
        <Text style={{ color: '#fff', fontSize: 22, fontWeight: 'bold', marginBottom: 6 }}>
          Meeting Preview
        </Text>
        <Text style={{ color: '#94a3b8', fontSize: 14, marginBottom: 24, textAlign: 'center' }}>
          Check your camera and audio settings before joining the meeting
        </Text>

        {/* Live Camera Preview Box */}
        <View style={{ width: '100%', height: 260, borderRadius: 20, backgroundColor: '#1e293b', overflow: 'hidden', justifyContent: 'center', alignItems: 'center', marginBottom: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }}>
          {localStream && !videoOff ? (
            <RTCView streamURL={localStream.toURL()} style={{ width: '100%', height: '100%' }} objectFit="cover" mirror />
          ) : (
            <View style={{ alignItems: 'center', gap: 12 }}>
              <MaterialIcons name="videocam-off" size={48} color="#64748b" />
              <Text style={{ color: '#94a3b8', fontSize: 14 }}>Camera is turned off</Text>
            </View>
          )}
        </View>

        {/* Audio & Video Control Toggle Row */}
        <View style={{ flexDirection: 'row', gap: 16, marginBottom: 24 }}>
          <TouchableOpacity 
            style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: muted ? '#ef4444' : '#334155', justifyContent: 'center', alignItems: 'center' }}
            onPress={toggleMute}
          >
            <MaterialIcons name={muted ? 'mic-off' : 'mic'} size={24} color="#fff" />
          </TouchableOpacity>

          <TouchableOpacity 
            style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: videoOff ? '#ef4444' : '#334155', justifyContent: 'center', alignItems: 'center' }}
            onPress={toggleVideo}
          >
            <MaterialIcons name={videoOff ? 'videocam-off' : 'videocam'} size={24} color="#fff" />
          </TouchableOpacity>
        </View>

        {/* Display Name Input */}
        <View style={{ width: '100%', marginBottom: 24 }}>
          <Text style={{ color: '#94a3b8', fontSize: 13, marginBottom: 8, fontWeight: '600' }}>Your Display Name</Text>
          <TextInput 
            style={{ backgroundColor: '#1e293b', color: '#fff', padding: 14, borderRadius: 12, fontSize: 15, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }}
            value={displayNameInput}
            onChangeText={setDisplayNameInput}
            placeholder="Enter display name"
            placeholderTextColor="#64748b"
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

  const remoteEntries = Object.entries(remoteStreams);

  return (
    <SafeAreaView style={s.root}>
      {/* Header */}
      <View style={s.header}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ color: '#fff', fontSize: 18, fontWeight: 'bold', flexShrink: 1 }} numberOfLines={1}>{meetingData?.name || 'Meeting Room'}</Text>
          {isRecording && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(239,68,68,0.2)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#ef4444' }} />
              <Text style={{ color: '#ef4444', fontSize: 11, fontWeight: 'bold' }}>
                {Math.floor(recordingSeconds / 60).toString().padStart(2, '0')}:{(recordingSeconds % 60).toString().padStart(2, '0')}
              </Text>
            </View>
          )}
        </View>
      </View>

      {/* Main Content */}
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
                  <Text style={{ color: '#94a3b8', fontSize: 11, marginBottom: 2 }}>{item.senderName || 'User'}</Text>
                  <Text style={{ color: '#fff', fontSize: 14 }}>{item.content}</Text>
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
            {/* Remote Videos Grid */}
            <ScrollView style={{ flex: 1, width: '100%' }} contentContainerStyle={{ flexGrow: 1, padding: 10, gap: 10, justifyContent: 'center', alignItems: 'center' }}>
              {participants.filter(p => p.userId !== authUser?._id).length === 0 ? (
                <View style={{ flex: 1, width: '100%', justifyContent: 'center', alignItems: 'center', gap: 12, paddingVertical: 40 }}>
                  <MaterialIcons name="groups" size={64} color="#334155" />
                  <Text style={{ color: '#94a3b8', fontSize: 16, fontWeight: 'bold' }}>Waiting for others to join...</Text>
                </View>
              ) : (
                participants.map((p) => {
                  if (p.userId === authUser?._id) return null;
                  const stream = remoteStreams[p.userId];
                  return (
                    <View key={p.userId} style={s.videoWrap}>
                      {stream ? (
                        <RTCView streamURL={stream.toURL()} style={s.video} objectFit="cover" />
                      ) : (
                        <View style={s.noVideo}>
                          <Text style={s.noVideoText}>{p.user?.name || 'Participant'}</Text>
                        </View>
                      )}
                      <View style={s.videoLabel}>
                        <Text style={{ color: '#fff', fontSize: 11 }}>
                          {p.user?.name || 'Participant'}
                        </Text>
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>

            {/* Draggable Movable 2D Self View PIP Card */}
            <Animated.View 
              style={[
                { 
                  transform: pan.getTranslateTransform(),
                  position: 'absolute', 
                  top: 80, 
                  left: 20, 
                  width: 130, 
                  height: 175, 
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
                  shadowRadius: 8
                }
              ]} 
              {...panResponder.panHandlers}
            >
              {localStream && !videoOff ? (
                <RTCView streamURL={localStream.toURL()} style={s.video} objectFit="cover" mirror />
              ) : (
                <View style={s.noVideo}><Text style={s.noVideoText}>{authUser?.name || 'You'}</Text></View>
              )}
              <View style={s.videoLabel}><Text style={{ color: '#fff', fontSize: 11, fontWeight: 'bold' }}>You {muted ? '🔇' : ''}</Text></View>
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
                bottom: 100 + (i * 20),
                right: 20,
                fontSize: 40,
              }}
            >
              {r.emoji}
            </Text>
          ))}
        </View>
      </View>

      {/* Controls */}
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
        <TouchableOpacity style={s.leaveBtn} onPress={handleLeave}>
          <Feather name="phone-off" size={24} color="#fff" />
        </TouchableOpacity>
      </View>

      {/* More Options Modal */}
      <Modal visible={showMoreOptions} animationType="slide" transparent>
        <TouchableOpacity style={s.modalBg} activeOpacity={1} onPress={() => setShowMoreOptions(false)}>
          <TouchableOpacity activeOpacity={1} style={s.modalContent}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>More Options</Text>
              <TouchableOpacity onPress={() => setShowMoreOptions(false)}>
                <Feather name="x" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
            <View style={s.gridMenu}>
              <TouchableOpacity style={s.gridItem} onPress={() => { setShowMoreOptions(false); setShowParticipants(true); }}>
                <Feather name="users" size={28} color="#3b82f6" />
                <Text style={s.gridItemText}>Members</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.gridItem} onPress={() => { setShowMoreOptions(false); setShowChat(!showChat); }}>
                <MaterialIcons name="chat" size={28} color="#10b981" />
                <Text style={s.gridItemText}>Chat</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.gridItem} onPress={() => { setShowMoreOptions(false); setShowWhiteboard(!showWhiteboard); }}>
                <MaterialIcons name="edit" size={28} color="#0ea5e9" />
                <Text style={s.gridItemText}>Whiteboard</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.gridItem} onPress={() => { setShowMoreOptions(false); toggleScreenShare(); }}>
                <Feather name="monitor" size={28} color={isScreenSharing ? "#ef4444" : "#22c55e"} />
                <Text style={s.gridItemText}>{isScreenSharing ? "Stop Share" : "Share Screen"}</Text>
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
              {isHost && (
                <TouchableOpacity style={s.gridItem} onPress={() => { setShowMoreOptions(false); toggleRecording(); }}>
                  <Feather name="circle" size={28} color={isRecording ? '#ef4444' : '#94a3b8'} />
                  <Text style={s.gridItemText}>{isRecording ? 'Stop Rec' : 'Record'}</Text>
                </TouchableOpacity>
              )}
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Breakout Rooms Modal */}
      <Modal visible={showBreakoutRooms} animationType="slide" transparent>
        <TouchableOpacity style={s.modalBg} activeOpacity={1} onPress={() => setShowBreakoutRooms(false)}>
          <TouchableOpacity activeOpacity={1} style={[s.modalContent, { height: '70%' }]}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Breakout Rooms</Text>
              <TouchableOpacity onPress={() => setShowBreakoutRooms(false)}>
                <Feather name="x" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
            
            {isHost && breakoutRooms.length === 0 && (
              <View style={{ marginBottom: 20 }}>
                <Text style={{ color: '#94a3b8', marginBottom: 12 }}>Create Breakout Rooms</Text>
                <TouchableOpacity style={{ backgroundColor: '#3b82f6', padding: 12, borderRadius: 8, alignItems: 'center' }} onPress={() => {
                  socketClient.getSocket()?.emit('breakout:create-rooms', { meetingId: id, numberOfRooms: 2, strategy: 'manual' });
                }}>
                  <Text style={{ color: '#fff', fontWeight: 'bold' }}>Create 2 Rooms</Text>
                </TouchableOpacity>
              </View>
            )}

            <ScrollView style={{ flex: 1 }}>
              {breakoutRooms.length === 0 ? (
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', marginTop: 40 }}>
                  <Feather name="users" size={48} color="#f97316" style={{ marginBottom: 16 }} />
                  <Text style={{ color: '#94a3b8', fontSize: 16 }}>No breakout rooms active.</Text>
                </View>
              ) : (
                breakoutRooms.map((room, i) => (
                  <View key={i} style={{ backgroundColor: '#1e293b', padding: 16, borderRadius: 12, marginBottom: 12 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <Text style={{ color: '#fff', fontSize: 18, fontWeight: 'bold' }}>{room.name}</Text>
                      {activeBreakoutRoom !== room.id ? (
                        <TouchableOpacity style={{ backgroundColor: '#3b82f6', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 }} onPress={() => {
                          socketClient.getSocket()?.emit('breakout:join-room', { meetingId: id, roomId: room.id });
                          setActiveBreakoutRoom(room.id);
                        }}>
                          <Text style={{ color: '#fff', fontSize: 12, fontWeight: 'bold' }}>Join</Text>
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity style={{ backgroundColor: '#ef4444', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 }} onPress={() => {
                          socketClient.getSocket()?.emit('breakout:leave-room', { meetingId: id, roomId: room.id });
                          setActiveBreakoutRoom(null);
                        }}>
                          <Text style={{ color: '#fff', fontSize: 12, fontWeight: 'bold' }}>Leave</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                    
                    <Text style={{ color: '#94a3b8', fontSize: 12, marginBottom: 8 }}>{room.participants?.length || 0} Participants</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {room.participants?.map((p: any, idx: number) => (
                        <View key={idx} style={{ backgroundColor: '#334155', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 }}>
                          <Text style={{ color: '#e2e8f0', fontSize: 12 }}>{p.user?.name || 'User'}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Reactions Panel Modal */}
      <Modal visible={showReactions} animationType="slide" transparent>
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
      <Modal visible={showPolls} animationType="slide" transparent>
        <TouchableOpacity style={s.modalBg} activeOpacity={1} onPress={() => { setShowPolls(false); setShowCreatePoll(false); }}>
          <TouchableOpacity activeOpacity={1} style={[s.modalContent, { height: '75%' }]}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Polls</Text>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                {isHost && !showCreatePoll && (
                  <TouchableOpacity onPress={() => setShowCreatePoll(true)} style={{ backgroundColor: '#ec4899', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 }}>
                    <Text style={{ color: '#fff', fontSize: 13, fontWeight: 'bold' }}>+ Create</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={() => { setShowPolls(false); setShowCreatePoll(false); }}>
                  <Feather name="x" size={24} color="#fff" />
                </TouchableOpacity>
              </View>
            </View>
            {showCreatePoll ? (
              <ScrollView style={{ flex: 1 }}>
                <Text style={{ color: '#94a3b8', marginBottom: 8 }}>Question</Text>
                <TextInput
                  value={pollQuestion}
                  onChangeText={setPollQuestion}
                  placeholder="Ask a question..."
                  placeholderTextColor="#475569"
                  style={{ backgroundColor: '#0f172a', color: '#fff', borderRadius: 10, padding: 12, marginBottom: 16 }}
                />
                <Text style={{ color: '#94a3b8', marginBottom: 8 }}>Options</Text>
                {pollOptions.map((opt, idx) => (
                  <View key={idx} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8 }}>
                    <TextInput
                      value={opt}
                      onChangeText={text => setPollOptions(prev => prev.map((o, i) => i === idx ? text : o))}
                      placeholder={`Option ${idx + 1}`}
                      placeholderTextColor="#475569"
                      style={{ flex: 1, backgroundColor: '#0f172a', color: '#fff', borderRadius: 10, padding: 12 }}
                    />
                    {pollOptions.length > 2 && (
                      <TouchableOpacity onPress={() => setPollOptions(prev => prev.filter((_, i) => i !== idx))}>
                        <Feather name="minus-circle" size={22} color="#ef4444" />
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
                <TouchableOpacity onPress={() => setPollOptions(prev => [...prev, ''])} style={{ alignItems: 'center', padding: 10 }}>
                  <Text style={{ color: '#ec4899' }}>+ Add Option</Text>
                </TouchableOpacity>
                <View style={{ flexDirection: 'row', gap: 12, marginTop: 16 }}>
                  <TouchableOpacity onPress={() => setShowCreatePoll(false)} style={{ flex: 1, padding: 14, borderRadius: 12, backgroundColor: '#334155', alignItems: 'center' }}>
                    <Text style={{ color: '#fff' }}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={createPoll} style={{ flex: 1, padding: 14, borderRadius: 12, backgroundColor: '#ec4899', alignItems: 'center' }}>
                    <Text style={{ color: '#fff', fontWeight: 'bold' }}>Launch Poll</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            ) : polls.length === 0 ? (
              <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                <Feather name="bar-chart-2" size={48} color="#ec4899" style={{ marginBottom: 16 }} />
                <Text style={{ color: '#94a3b8', fontSize: 16 }}>{isHost ? 'Create the first poll.' : 'No active polls.'}</Text>
              </View>
            ) : (
              <ScrollView style={{ flex: 1 }}>
                {polls.map((poll, pi) => {
                  const totalVotes = poll.options?.reduce((sum: number, o: any) => sum + (o.votes || 0), 0) || 0;
                  return (
                    <View key={poll._id || pi} style={{ backgroundColor: '#0f172a', borderRadius: 14, padding: 16, marginBottom: 14 }}>
                      <Text style={{ color: '#fff', fontSize: 16, fontWeight: 'bold', marginBottom: 12 }}>{poll.question}</Text>
                      {poll.options?.map((opt: any, oi: number) => {
                        const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;
                        return (
                          <TouchableOpacity key={oi} onPress={() => votePoll(poll._id, oi)} style={{ marginBottom: 10 }}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                              <Text style={{ color: '#e2e8f0' }}>{opt.text}</Text>
                              <Text style={{ color: '#94a3b8' }}>{pct}%</Text>
                            </View>
                            <View style={{ height: 8, backgroundColor: '#1e293b', borderRadius: 4, overflow: 'hidden' }}>
                              <View style={{ width: `${pct}%` as any, height: '100%', backgroundColor: '#ec4899', borderRadius: 4 }} />
                            </View>
                          </TouchableOpacity>
                        );
                      })}
                      <Text style={{ color: '#475569', fontSize: 12, marginTop: 8 }}>{totalVotes} votes</Text>
                    </View>
                  );
                })}
              </ScrollView>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Q&A Modal */}
      <Modal visible={showQA} animationType="slide" transparent>
        <TouchableOpacity style={s.modalBg} activeOpacity={1} onPress={() => setShowQA(false)}>
          <TouchableOpacity activeOpacity={1} style={[s.modalContent, { height: '75%' }]}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Q&A ({questions.length})</Text>
              <TouchableOpacity onPress={() => setShowQA(false)}>
                <Feather name="x" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16, alignItems: 'center' }}>
              <TextInput
                value={qaInput}
                onChangeText={setQaInput}
                placeholder="Ask a question..."
                placeholderTextColor="#475569"
                style={{ flex: 1, backgroundColor: '#0f172a', color: '#fff', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, fontSize: 14 }}
                onSubmitEditing={submitQuestion}
                returnKeyType="send"
              />
              <TouchableOpacity onPress={submitQuestion} style={{ backgroundColor: '#a855f7', padding: 12, borderRadius: 20 }}>
                <Feather name="send" size={18} color="#fff" />
              </TouchableOpacity>
            </View>
            {questions.length === 0 ? (
              <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                <Feather name="help-circle" size={48} color="#a855f7" style={{ marginBottom: 16 }} />
                <Text style={{ color: '#94a3b8', fontSize: 16 }}>No questions yet. Ask the first one!</Text>
              </View>
            ) : (
              <ScrollView style={{ flex: 1 }}>
                {questions.map((q, qi) => (
                  <View key={q._id || qi} style={{ backgroundColor: '#0f172a', borderRadius: 14, padding: 14, marginBottom: 12 }}>
                    <Text style={{ color: '#fff', fontSize: 15, marginBottom: 8 }}>{q.content}</Text>
                    {q.answer && (
                      <View style={{ backgroundColor: '#1e3a5f', padding: 10, borderRadius: 8, marginBottom: 8 }}>
                        <Text style={{ color: '#93c5fd', fontSize: 12, fontWeight: 'bold', marginBottom: 2 }}>Answer:</Text>
                        <Text style={{ color: '#e2e8f0', fontSize: 13 }}>{q.answer}</Text>
                      </View>
                    )}
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ color: '#64748b', fontSize: 12 }}>{q.anonymous ? 'Anonymous' : (q.askerName || 'User')}</Text>
                      <TouchableOpacity onPress={() => upvoteQuestion(q._id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Feather name="arrow-up" size={16} color="#a855f7" />
                        <Text style={{ color: '#a855f7', fontWeight: 'bold' }}>{q.upvotes || 0}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </ScrollView>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Participants Modal with Host Controls */}
      <Modal visible={showParticipants} animationType="slide" transparent>
        <TouchableOpacity style={s.modalBg} activeOpacity={1} onPress={() => setShowParticipants(false)}>
          <TouchableOpacity activeOpacity={1} style={[s.modalContent, { height: '70%' }]}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Participants ({participants.length})</Text>
              <TouchableOpacity onPress={() => setShowParticipants(false)}>
                <Feather name="x" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
            
            {isHost && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 }}>
                <TouchableOpacity style={{ backgroundColor: '#1e293b', padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#334155' }}>
                  <Text style={{ color: '#fff' }}>Mute All</Text>
                </TouchableOpacity>
                <TouchableOpacity style={{ backgroundColor: '#ef4444', padding: 10, borderRadius: 8 }} onPress={() => {
                   socketClient.getSocket()?.emit('meeting:end', { meetingId: id });
                   router.back();
                }}>
                  <Text style={{ color: '#fff', fontWeight: 'bold' }}>End Meeting</Text>
                </TouchableOpacity>
              </View>
            )}

            <ScrollView>
              {participants.map((p, i) => (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#334155' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                      <Text style={{ color: '#fff', fontWeight: 'bold' }}>{p.user?.name?.charAt(0) || 'U'}</Text>
                    </View>
                    <View>
                      <Text style={{ color: '#fff', fontSize: 16 }}>{p.user?.name || 'User'}</Text>
                      <Text style={{ color: '#94a3b8', fontSize: 12 }}>{p.role}</Text>
                    </View>
                  </View>
                  {isHost && p.userId !== authUser?._id && (
                    <TouchableOpacity onPress={() => {
                       socketClient.getSocket()?.emit('meeting:remove-participant', { meetingId: id, userId: p.userId });
                    }}>
                      <Feather name="user-minus" size={20} color="#ef4444" />
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Breakout Rooms Modal */}
      <Modal visible={showBreakoutRooms} animationType="slide" transparent>
        <TouchableOpacity style={s.modalBg} activeOpacity={1} onPress={() => setShowBreakoutRooms(false)}>
          <TouchableOpacity activeOpacity={1} style={[s.modalContent, { height: '70%' }]}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Breakout Rooms ({breakoutRooms.length})</Text>
              <TouchableOpacity onPress={() => setShowBreakoutRooms(false)}>
                <Feather name="x" size={24} color="#fff" />
              </TouchableOpacity>
            </View>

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
                  onPress={handleCreateBreakoutRoomsSubmit}
                >
                  <Text style={{ color: '#fff', fontWeight: 'bold' }}>Create</Text>
                </TouchableOpacity>
              </View>
            </View>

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
                      <Text style={{ color: '#94a3b8', fontSize: 12 }}>{room.participants?.length || 0} participants</Text>
                    </View>
                    <TouchableOpacity 
                      style={{ backgroundColor: '#3b82f6', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}
                      onPress={() => {
                        setActiveBreakoutRoom(room.id);
                        socketClient.getSocket()?.emit('breakout:join', { meetingId: id, roomId: room.id });
                        Alert.alert('Joined Room', `Joined ${room.name || `Breakout Room ${idx + 1}`}`);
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

    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 36) + 14 : 54,
    backgroundColor: '#1e293b',
  },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold', flex: 1, marginRight: 12 },
  headerBtn: { backgroundColor: 'rgba(255,255,255,0.1)', padding: 8, borderRadius: 8 },
  content: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center' },
  videoGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 10, gap: 10, justifyContent: 'center', alignItems: 'flex-start' },
  videoWrap: { width: 160, height: 200, backgroundColor: '#1e293b', borderRadius: 16, overflow: 'hidden', position: 'relative' },
  video: { width: '100%', height: '100%' },
  noVideo: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#1e293b' },
  noVideoText: { color: '#94a3b8', fontSize: 14, fontWeight: 'bold' },
  videoLabel: {
    position: 'absolute', bottom: 6, left: 6, right: 6,
    backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 8,
    paddingHorizontal: 6, paddingVertical: 2, alignItems: 'center',
  },
  controls: {
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    padding: 20, gap: 16, backgroundColor: '#1e293b',
  },
  ctrlBtn: {
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center',
  },
  ctrlBtnOff: { backgroundColor: '#ef4444' },
  leaveBtn: {
    width: 60, height: 60, borderRadius: 30,
    backgroundColor: '#ef4444', justifyContent: 'center', alignItems: 'center',
  },
  modalBg: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#1e293b', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24,
  },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24,
  },
  modalTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  gridMenu: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 24,
  },
  gridItem: {
    width: '30%', alignItems: 'center', gap: 8,
  },
  gridItemText: { color: '#94a3b8', fontSize: 12, fontWeight: 'bold' },
});
