import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, ActivityIndicator, Alert, ScrollView, FlatList } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialIcons, Feather } from '@expo/vector-icons';
// Import WebRTC dynamically to prevent Expo Go from crashing if native modules are missing
let RTCView: any, mediaDevices: any, RTCPeerConnection: any, RTCSessionDescription: any, RTCIceCandidate: any;
try {
  const webrtc = require('react-native-webrtc');
  RTCView = webrtc.RTCView;
  mediaDevices = webrtc.mediaDevices;
  RTCPeerConnection = webrtc.RTCPeerConnection;
  RTCSessionDescription = webrtc.RTCSessionDescription;
  RTCIceCandidate = webrtc.RTCIceCandidate;
} catch (e) {
  console.log('WebRTC native module not found. Mocking for Expo Go testing.');
  RTCView = ({ style }: any) => <View style={[style, { backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' }]}><Text style={{color: 'white'}}>No Video (Expo Go)</Text></View>;
  mediaDevices = { getUserMedia: () => Promise.reject(new Error('WebRTC not supported in Expo Go')) };
  RTCPeerConnection = class { addEventListener(){} addTrack(){} close(){} createOffer(){return Promise.resolve({})} createAnswer(){return Promise.resolve({})} setLocalDescription(){return Promise.resolve()} setRemoteDescription(){return Promise.resolve()} addIceCandidate(){return Promise.resolve()} };
  RTCSessionDescription = class {};
  RTCIceCandidate = class {};
}
import { useSelector } from 'react-redux';
import { socketClient } from '../../../src/core/socket/socketClient';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';
import { RootState } from '../../../src/store';
import Whiteboard from '../../../src/components/meetings/Whiteboard';

const ICE_SERVERS = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

export default function MeetingRoomScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const authUser = useSelector((state: RootState) => state.auth.user);
  
  const [localStream, setLocalStream] = useState<any>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, any>>({});
  const [meetingData, setMeetingData] = useState<any>(null);
  const [participants, setParticipants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showWhiteboard, setShowWhiteboard] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [chatMessages, setChatMessages] = useState<any[]>([]);
  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [chatInput, setChatInput] = useState('');

  const pcs = useRef<Record<string, RTCPeerConnection>>({});
  const localStreamRef = useRef<any>(null);

  const joinedRef = useRef(false); // true only after meeting:joined received

  const createPeerConnection = (targetUserId: string, stream: any) => {
    const pc = new RTCPeerConnection(ICE_SERVERS);
    pcs.current[targetUserId] = pc;

    stream.getTracks().forEach((track: any) => pc.addTrack(track, stream));

    pc.addEventListener('track', (event: any) => {
      const remoteStream = event.streams?.[0];
      if (remoteStream) {
        setRemoteStreams(prev => ({ ...prev, [targetUserId]: remoteStream }));
      }
    });

    pc.addEventListener('icecandidate', (event: any) => {
      if (event.candidate) {
        socketClient.getSocket()?.emit('webrtc:signal', {
          targetUserId,
          signal: { type: 'candidate', candidate: event.candidate },
        });
      }
    });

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

    // Register all listeners BEFORE emitting join to avoid race condition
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

    socket.on('meeting:error', (err: any) => {
      Alert.alert('Meeting Error', err.message || 'Something went wrong');
      setLoading(false);
    });

    socket.on('meeting:ended', () => {
      Alert.alert('Meeting Ended', 'The host has ended this meeting.');
      router.back();
    });

    const init = async () => {
      try {
        // REST join (best effort — ignore error for public meetings)
        await axiosClient.post(ENDPOINTS.MEETINGS.JOIN(id as string)).catch(() => {});

        // Try camera+mic; fall back to audio-only if camera unavailable (emulator)
        try {
          stream = await mediaDevices.getUserMedia({ audio: true, video: { facingMode: 'user' } });
        } catch {
          try {
            stream = await mediaDevices.getUserMedia({ audio: true, video: false });
          } catch {
            // No media at all — continue without stream (listen-only)
          }
        }

        if (stream) {
          setLocalStream(stream);
          localStreamRef.current = stream;
        }

        // Emit join AFTER listeners are already registered above
        socket.emit('meeting:join', { meetingId: id, displayName: authUser?.name });

      } catch (err: any) {
        console.error('Meeting init error', err);
        setLoading(false);
      }
    };

    init();

    return () => {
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
        // Only leave if we actually joined — prevents deleting meeting on loading-screen back navigations
        if (joinedRef.current) {
          socket.emit('meeting:leave', { meetingId: id });
          axiosClient.post(ENDPOINTS.MEETINGS.LEAVE(id as string)).catch(() => {});
        }
      }
    };
  }, [id]);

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

  const remoteEntries = Object.entries(remoteStreams);

  return (
    <SafeAreaView style={s.root}>
      {/* Header */}
      <View style={s.header}>
        <Text style={s.headerTitle} numberOfLines={1}>{meetingData?.name || 'Meeting Room'}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TouchableOpacity onPress={() => setShowChat(!showChat)} style={s.headerBtn}>
            <MaterialIcons name="chat" size={20} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setShowWhiteboard(!showWhiteboard)} style={s.headerBtn}>
            <MaterialIcons name="edit" size={20} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Content */}
      <View style={s.content}>
        {loading ? (
          <ActivityIndicator size="large" color="#3b82f6" />
        ) : showWhiteboard ? (
          <Whiteboard meetingId={id as string} />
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
              <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10 }}>
                <Text style={{ color: chatInput ? '#fff' : '#64748b' }} onPress={() => {}} >{chatInput || 'Type a message...'}</Text>
              </View>
              <TouchableOpacity onPress={sendChatMessage} style={{ backgroundColor: '#3b82f6', padding: 10, borderRadius: 20 }}>
                <Feather name="send" size={20} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <ScrollView style={{ flex: 1, width: '100%' }} contentContainerStyle={s.videoGrid}>
            {/* Local Video (PiP style) */}
            <View style={s.videoWrap}>
              {localStream && !videoOff ? (
                <RTCView streamURL={localStream.toURL()} style={s.video} objectFit="cover" />
              ) : (
                <View style={s.noVideo}><Text style={s.noVideoText}>{authUser?.name || 'You'}</Text></View>
              )}
              <View style={s.videoLabel}><Text style={{ color: '#fff', fontSize: 11 }}>You {muted ? '🔇' : ''}</Text></View>
            </View>

            {/* Remote Videos */}
            {remoteEntries.map(([userId, stream]) => {
              const participant = participants.find(p => p.userId === userId);
              return (
                <View key={userId} style={s.videoWrap}>
                  <RTCView streamURL={stream.toURL()} style={s.video} objectFit="cover" />
                  <View style={s.videoLabel}>
                    <Text style={{ color: '#fff', fontSize: 11 }}>
                      {participant?.displayName || 'Participant'} {participant?.isMuted ? '🔇' : ''}
                    </Text>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        )}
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
        <TouchableOpacity style={s.ctrlBtn} onPress={() => setShowWhiteboard(!showWhiteboard)}>
          <MaterialIcons name="edit" size={22} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity style={s.leaveBtn} onPress={handleLeave}>
          <Feather name="phone-off" size={24} color="#fff" />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 16, backgroundColor: '#1e293b',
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
});
