import React, { useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, Dimensions, Platform } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { useCallManager } from '../../hooks/useCallManager';

const { width, height } = Dimensions.get('window');

export default function CallRoomScreen() {
  const router = useRouter();
  const { roomId, type = 'video', chatName = 'Unknown User' } = useLocalSearchParams();
  
  const {
    callDuration,
    formatDuration,
    callStatus,
    isMuted,
    isVideoOff,
    isSpeakerOn,
    toggleMute,
    toggleVideo,
    toggleSpeaker,
    endCall
  } = useCallManager(roomId as string, type as 'audio' | 'video');

  useEffect(() => {
    if (callStatus === 'ended') {
      setTimeout(() => router.back(), 500); // Slight delay for animation/feedback
    }
  }, [callStatus]);

  useEffect(() => {
    return () => {
      if (callStatus !== 'ended') {
        endCall();
      }
    };
  }, [callStatus, endCall]);

  const initials = (name: string) => name ? name.substring(0, 2).toUpperCase() : 'U';

  const isAudioOnly = type === 'audio';

  return (
    <SafeAreaView style={s.container}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={endCall} style={s.iconButton}>
          <Feather name="chevron-down" size={28} color="#fff" />
        </TouchableOpacity>
        <View style={s.headerCenter}>
          <Text style={s.headerTitle}>{isAudioOnly ? 'Voice Call' : 'Video Call'}</Text>
          <View style={s.statusRow}>
            {callStatus === 'connected' && <View style={s.greenDot} />}
            <Text style={s.headerStatus}>
              {callStatus === 'connected' ? formatDuration(callDuration) : 
               callStatus === 'ringing' ? 'Ringing...' : 'Connecting...'}
            </Text>
          </View>
        </View>
        <TouchableOpacity style={s.iconButton}>
          <MaterialIcons name="person-add" size={24} color="#fff" />
        </TouchableOpacity>
      </View>

      {/* Main Video/Avatar Area */}
      <View style={s.mainArea}>
        {isAudioOnly || isVideoOff ? (
          // Audio Call / Video Off UI
          <View style={s.avatarContainer}>
            <View style={[s.avatar, callStatus === 'ringing' && s.avatarRinging]}>
              <Text style={s.avatarText}>{initials(chatName as string)}</Text>
            </View>
            <Text style={s.callerName}>{chatName}</Text>
            {isMuted && <Text style={s.mutedWarning}>Microphone is muted</Text>}
          </View>
        ) : (
          // Video Call UI (Mocked)
          <View style={s.videoMockContainer}>
            {callStatus === 'connected' ? (
              <View style={s.remoteVideoMock}>
                <Text style={s.mockText}>Remote Video Stream</Text>
                <Text style={s.callerNameOverlay}>{chatName}</Text>
              </View>
            ) : (
              <View style={s.avatarContainer}>
                <View style={[s.avatar, callStatus === 'ringing' && s.avatarRinging]}>
                  <Text style={s.avatarText}>{initials(chatName as string)}</Text>
                </View>
                <Text style={s.callerName}>{chatName}</Text>
              </View>
            )}

            {/* Local PiP */}
            <View style={s.localPip}>
              <Text style={s.mockTextSmall}>Local</Text>
            </View>
          </View>
        )}
      </View>

      {/* Controls Bar */}
      <View style={s.controlsBar}>
        <View style={s.controlsRow}>
          <TouchableOpacity 
            style={[s.controlBtn, !isSpeakerOn && s.controlBtnActive]} 
            onPress={toggleSpeaker}
          >
            <MaterialIcons name={isSpeakerOn ? "volume-up" : "volume-off"} size={28} color="#fff" />
          </TouchableOpacity>

          {!isAudioOnly && (
            <TouchableOpacity 
              style={[s.controlBtn, isVideoOff && s.controlBtnActive]} 
              onPress={toggleVideo}
            >
              <MaterialIcons name={isVideoOff ? "videocam-off" : "videocam"} size={28} color="#fff" />
            </TouchableOpacity>
          )}

          <TouchableOpacity 
            style={[s.controlBtn, isMuted && s.controlBtnActive]} 
            onPress={toggleMute}
          >
            <MaterialIcons name={isMuted ? "mic-off" : "mic"} size={28} color="#fff" />
          </TouchableOpacity>

          <TouchableOpacity style={s.endCallBtn} onPress={endCall}>
            <MaterialIcons name="call-end" size={32} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a' },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: Platform.OS === 'android' ? 40 : 10,
    paddingBottom: 20, zIndex: 10,
  },
  headerCenter: { alignItems: 'center' },
  headerTitle: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  greenDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#22c55e' },
  headerStatus: { color: '#cbd5e1', fontSize: 14 },
  iconButton: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.1)',
    justifyContent: 'center', alignItems: 'center'
  },
  mainArea: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  avatarContainer: { alignItems: 'center', gap: 20 },
  avatar: {
    width: 140, height: 140, borderRadius: 70, backgroundColor: '#3b82f6',
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 4, borderColor: 'rgba(255,255,255,0.1)'
  },
  avatarRinging: { borderColor: '#3b82f6' },
  avatarText: { color: '#fff', fontSize: 48, fontWeight: 'bold' },
  callerName: { color: '#fff', fontSize: 24, fontWeight: 'bold' },
  mutedWarning: { color: '#f87171', fontSize: 14, marginTop: 10 },
  
  videoMockContainer: { flex: 1, width: '100%', backgroundColor: '#000' },
  remoteVideoMock: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#1e293b' },
  mockText: { color: '#64748b', fontSize: 18, fontWeight: '600' },
  callerNameOverlay: { position: 'absolute', bottom: 30, left: 20, color: '#fff', fontSize: 18, fontWeight: 'bold' },
  localPip: {
    position: 'absolute', top: 20, right: 20, width: 100, height: 140,
    backgroundColor: '#334155', borderRadius: 12, borderWidth: 2, borderColor: '#64748b',
    justifyContent: 'center', alignItems: 'center', overflow: 'hidden'
  },
  mockTextSmall: { color: '#94a3b8', fontSize: 12 },

  controlsBar: {
    backgroundColor: 'rgba(15, 23, 42, 0.95)', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)',
    paddingVertical: 30, paddingHorizontal: 30, paddingBottom: Platform.OS === 'ios' ? 40 : 30
  },
  controlsRow: {
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 20
  },
  controlBtn: {
    width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center', alignItems: 'center'
  },
  controlBtnActive: {
    backgroundColor: '#fff'
  },
  endCallBtn: {
    width: 70, height: 70, borderRadius: 35, backgroundColor: '#ef4444',
    justifyContent: 'center', alignItems: 'center', marginLeft: 10
  }
});
