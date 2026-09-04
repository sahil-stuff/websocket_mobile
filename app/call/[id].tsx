import React, { useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, Platform, StatusBar, Image } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallManager } from '../../src/hooks/useCallManager';
import { useSelector } from 'react-redux';
import { RootState } from '../../src/store';
import { MaterialIcons, Feather } from '@expo/vector-icons';

// RTCView safely imported — only works with native builds
let RTCView: any = null;
try {
  RTCView = require('react-native-webrtc').RTCView;
} catch {}

export default function CallScreen() {
  const params = useLocalSearchParams<{
    id?: string;
    type?: 'audio' | 'video';
    chatName?: string;
    avatarUrl?: string;
    isVoiceChannel?: string;
    mode?: string;
    recipientId?: string;
  }>();
  const id = params.id;
  const type = params.type || 'video';
  const chatName = params.chatName || 'Unknown';
  const avatarUrl = params.avatarUrl;
  const isVoiceChannel = params.isVoiceChannel;
  const mode = params.mode;
  const recipientId = params.recipientId;
  const router = useRouter();
  const currentUser = useSelector((state: RootState) => state.auth.user);

  const {
    state,
    callStatus,
    callDuration,
    formatDuration,
    isMuted,
    isVideoOff,
    isSpeakerOn,
    initiateCall,
    joinCall,
    leaveCall,
    toggleMute,
    toggleVideo,
    toggleSpeaker,
    switchCamera,
  } = useCallManager(id, type, isVoiceChannel === 'true');

  // Auto-initiate or auto-join call
  useEffect(() => {
    if (callStatus === 'idle') {
      if (mode === 'initiate' && recipientId) {
        initiateCall(recipientId, type, id).catch(() => {});
      } else if (id) {
        joinCall(id).catch(() => {});
      }
    }
  }, [id, callStatus, mode, recipientId]);

  // Navigate back when call ends/fails
  useEffect(() => {
    if (callStatus === 'ended' || callStatus === 'failed') {
      const timer = setTimeout(() => router.back(), 2000);
      return () => clearTimeout(timer);
    }
  }, [callStatus, router]);

  const participantsArray = Array.from(state.participants.values());
  const statusLabel = callStatus === 'connected'
    ? formatDuration(callDuration)
    : callStatus === 'ringing' ? 'Ringing...'
    : callStatus === 'connecting' ? 'Connecting...'
    : callStatus === 'ended' ? 'Call ended'
    : callStatus === 'failed' ? 'Call failed'
    : '';

    // Helper to get full avatar URL
    const getFullAvatarUrl = (url: string | undefined) => {
      if (!url) return null;
      if (url.startsWith('http')) return url;
      // Use EXPO_PUBLIC_SOCKET_SERVER_URL since uploads are usually hosted on the root server, not /api
      return `${process.env.EXPO_PUBLIC_SOCKET_SERVER_URL || 'https://websocket-chat-app-x7xr.onrender.com'}${url}`;
    };
    
    const [imageErrors, setImageErrors] = React.useState<Record<string, boolean>>({});

    const handleImageError = (id: string) => {
      setImageErrors(prev => ({ ...prev, [id]: true }));
    };

    const renderParticipantVideo = (participant: any) => {
    if (RTCView && participant.stream) {
      return (
        <RTCView
          streamURL={participant.stream.toURL()}
          style={StyleSheet.absoluteFill}
          objectFit="cover"
          mirror={participant.userId === currentUser?._id}
        />
      );
    }
    // Fallback avatar
    const initials = (participant.userName || 'U').substring(0, 2).toUpperCase();
    const fullAvatarUrl = getFullAvatarUrl(avatarUrl);
    
    return (
      <View style={styles.avatarFallback}>
        {fullAvatarUrl && participant.userId !== currentUser?._id && !imageErrors[participant.userId] ? (
          <Image 
            source={{ uri: fullAvatarUrl }} 
            style={styles.avatarImage} 
            onError={() => handleImageError(participant.userId)}
          />
        ) : (
          <View style={styles.initialsCircle}>
            <Text style={styles.initialsText}>{initials}</Text>
          </View>
        )}
        <Text style={styles.participantName}>{participant.userName}</Text>
        {participant.isMuted && (
          <View style={styles.mutedBadge}>
            <MaterialIcons name="mic-off" size={14} color="#fff" />
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#090d16" />

      {/* Video Grid / Avatar Area */}
      <View style={styles.mainArea}>
        {participantsArray.length === 0 ? (
          // No remote participants yet — show callee info
          <View style={styles.waitingContainer}>
            <View style={styles.avatarOuterRing}>
              <View style={styles.avatarInnerRing}>
                {getFullAvatarUrl(avatarUrl) && !imageErrors['callee'] ? (
                  <Image 
                    source={{ uri: getFullAvatarUrl(avatarUrl)! }} 
                    style={styles.bigAvatar} 
                    onError={() => handleImageError('callee')}
                  />
                ) : (
                  <View style={[styles.bigAvatar, styles.initialsCircleLarge]}>
                    <Text style={styles.initialsLargeText}>
                      {(chatName || 'U').substring(0, 2).toUpperCase()}
                    </Text>
                  </View>
                )}
              </View>
            </View>
            <Text style={styles.callerName}>{chatName}</Text>
            <Text style={styles.statusText}>{statusLabel}</Text>
          </View>
        ) : (
          <View style={styles.videoGrid}>
            {/* Local stream */}
            {state.localStream && (
              <View style={styles.localVideoContainer}>
                {renderParticipantVideo({ userId: currentUser?._id, userName: 'You', stream: state.localStream, isMuted })}
              </View>
            )}
            {/* Remote participants */}
            {participantsArray.map(p => (
              <View key={p.userId} style={styles.remoteVideoContainer}>
                {renderParticipantVideo(p)}
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Top Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity onPress={leaveCall} style={styles.topBtn}>
          <Feather name="x" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={styles.topCenter}>
          <Text style={styles.callStatusText}>{statusLabel}</Text>
          {state.error ? <Text style={styles.errorText}>{state.error}</Text> : null}
        </View>
        {type === 'video' && (
          <TouchableOpacity onPress={switchCamera} style={styles.topBtn}>
            <Feather name="rotate-cw" size={22} color="#fff" />
          </TouchableOpacity>
        )}
      </View>

      {/* Bottom Controls */}
      <View style={styles.bottomControls}>
        <TouchableOpacity onPress={toggleSpeaker} style={[styles.controlBtn, isSpeakerOn && styles.controlBtnActive]}>
          <MaterialIcons name={isSpeakerOn ? 'volume-up' : 'volume-off'} size={26} color={isSpeakerOn ? '#000' : '#fff'} />
          <Text style={[styles.controlLabel, isSpeakerOn && { color: '#000' }]}>Speaker</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={toggleMute} style={[styles.controlBtn, isMuted && styles.controlBtnActive]}>
          <MaterialIcons name={isMuted ? 'mic-off' : 'mic'} size={26} color={isMuted ? '#000' : '#fff'} />
          <Text style={[styles.controlLabel, isMuted && { color: '#000' }]}>Mute</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={leaveCall} style={styles.endCallBtn}>
          <MaterialIcons name="call-end" size={30} color="#fff" />
          <Text style={[styles.controlLabel, { color: '#fff' }]}>End</Text>
        </TouchableOpacity>

        {type === 'video' && (
          <TouchableOpacity onPress={toggleVideo} style={[styles.controlBtn, isVideoOff && styles.controlBtnActive]}>
            <MaterialIcons name={isVideoOff ? 'videocam-off' : 'videocam'} size={26} color={isVideoOff ? '#000' : '#fff'} />
            <Text style={[styles.controlLabel, isVideoOff && { color: '#000' }]}>Video</Text>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f1524' },
  mainArea: { flex: 1 },
  waitingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16 },
  avatarOuterRing: { width: 180, height: 180, borderRadius: 90, borderWidth: 2, borderColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center' },
  avatarInnerRing: { width: 170, height: 170, borderRadius: 85, backgroundColor: '#db2777', borderWidth: 4, borderColor: '#f8fafc', justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  bigAvatar: { width: 170, height: 170, borderRadius: 85 },
  initialsCircleLarge: { backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' },
  initialsLargeText: { color: '#fff', fontSize: 64, fontWeight: 'bold' },
  callerName: { color: '#f8fafc', fontSize: 28, fontWeight: 'bold', marginTop: 12 },
  statusText: { color: '#94a3b8', fontSize: 16 },
  videoGrid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', padding: 8, gap: 8 },
  localVideoContainer: { width: 120, height: 160, borderRadius: 12, overflow: 'hidden', backgroundColor: '#1e293b', borderWidth: 2, borderColor: '#3b82f6', position: 'absolute', bottom: 16, right: 16, zIndex: 10 },
  remoteVideoContainer: { flex: 1, minHeight: 200, borderRadius: 16, overflow: 'hidden', backgroundColor: '#1e293b' },
  avatarFallback: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#1e293b', gap: 8 },
  avatarImage: { width: 80, height: 80, borderRadius: 40 },
  initialsCircle: { width: 80, height: 80, borderRadius: 40, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' },
  initialsText: { color: '#fff', fontSize: 28, fontWeight: 'bold' },
  participantName: { color: '#fff', fontSize: 14, fontWeight: '500' },
  mutedBadge: { position: 'absolute', top: 8, right: 8, backgroundColor: 'rgba(239,68,68,0.85)', borderRadius: 10, padding: 4 },
  topBar: { position: 'absolute', top: Platform.OS === 'android' ? (StatusBar.currentHeight || 0) + 8 : 8, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', zIndex: 20 },
  topBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(15,23,42,0.75)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center' },
  topCenter: { flex: 1, alignItems: 'center' },
  callStatusText: { color: '#fff', fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
  errorText: { color: '#f87171', fontSize: 11, marginTop: 2 },
  bottomControls: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 20, paddingBottom: Platform.OS === 'android' ? 24 : 32, paddingHorizontal: 20, paddingTop: 12, backgroundColor: 'rgba(15,23,42,0.85)' },
  controlBtn: { alignItems: 'center', gap: 4, width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center' },
  controlBtnActive: { backgroundColor: '#f8fafc' },
  controlLabel: { color: '#cbd5e1', fontSize: 11, fontWeight: '500' },
  endCallBtn: { alignItems: 'center', gap: 4, width: 64, height: 64, borderRadius: 32, backgroundColor: '#ef4444', justifyContent: 'center' },
});
