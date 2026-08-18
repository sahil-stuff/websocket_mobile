import React, { useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, Dimensions, Platform, Image } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { useCallManager } from '../../hooks/useCallManager';

const { width, height } = Dimensions.get('window');

export default function CallRoomScreen() {
  const router = useRouter();
  const { roomId, type = 'video', chatName = 'Unknown User', avatarUrl } = useLocalSearchParams();
  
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
      <View style={s.mainArea}>
        <View style={s.avatarContainer}>
          {/* Mocking the avatar from the screenshot */}
          <View style={s.avatarWrap}>
            <View style={s.avatarOuterRing}>
              <View style={s.avatarInnerRing}>
                {avatarUrl ? (
                  <Image 
                    source={{ uri: (avatarUrl as string).startsWith('http') ? (avatarUrl as string) : `https://websocket-chat-app-x7xr.onrender.com/${avatarUrl}` }} 
                    style={{ width: 170, height: 170, borderRadius: 85 }} 
                  />
                ) : (
                  <Text style={s.avatarText}>{initials(chatName as string)}</Text>
                )}
              </View>
            </View>
          </View>
          <Text style={s.callerName}>{chatName}</Text>
          <Text style={s.statusText}>
            {callStatus === 'connected' ? formatDuration(callDuration) : 'Connecting...'}
          </Text>
        </View>
      </View>

      <View style={s.controlsBar}>
        <View style={s.controlItem}>
          <TouchableOpacity 
            style={[s.controlBtn, isSpeakerOn && s.controlBtnActive]} 
            onPress={toggleSpeaker}
          >
            <MaterialIcons name={isSpeakerOn ? "volume-up" : "volume-off"} size={28} color={isSpeakerOn ? "#000" : "#fff"} />
          </TouchableOpacity>
          <Text style={s.controlLabel}>Speaker</Text>
        </View>

        <View style={s.controlItem}>
          <TouchableOpacity 
            style={[s.controlBtn, isMuted && s.controlBtnActive]} 
            onPress={toggleMute}
          >
            <MaterialIcons name={isMuted ? "mic-off" : "mic"} size={28} color={isMuted ? "#000" : "#fff"} />
          </TouchableOpacity>
          <Text style={s.controlLabel}>Mute</Text>
        </View>

        <View style={s.controlItem}>
          <TouchableOpacity style={s.endCallBtn} onPress={endCall}>
            <MaterialIcons name="call-end" size={28} color="#fff" />
          </TouchableOpacity>
          <Text style={s.controlLabel}>End Call</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f1524' },
  mainArea: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  avatarContainer: { alignItems: 'center', gap: 16 },
  avatarWrap: {
    width: 220, height: 220, borderRadius: 110,
    backgroundColor: 'rgba(255,255,255,0.05)',
    justifyContent: 'center', alignItems: 'center',
  },
  avatarOuterRing: {
    width: 180, height: 180, borderRadius: 90,
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.1)',
    justifyContent: 'center', alignItems: 'center',
  },
  avatarInnerRing: {
    width: 170, height: 170, borderRadius: 85,
    backgroundColor: '#db2777', // Default generic avatar color
    borderWidth: 4, borderColor: '#f8fafc',
    justifyContent: 'center', alignItems: 'center',
  },
  avatarText: { color: '#fff', fontSize: 64, fontWeight: 'bold' },
  callerName: { color: '#f8fafc', fontSize: 32, fontWeight: 'bold', marginTop: 12 },
  statusText: { color: '#94a3b8', fontSize: 16 },
  controlsBar: {
    flexDirection: 'row', justifyContent: 'center', gap: 40,
    paddingBottom: Platform.OS === 'ios' ? 60 : 40,
  },
  controlItem: { alignItems: 'center', gap: 10 },
  controlBtn: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center', alignItems: 'center',
  },
  controlBtnActive: { backgroundColor: '#f8fafc' },
  endCallBtn: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: '#ef4444',
    justifyContent: 'center', alignItems: 'center',
  },
  controlLabel: { color: '#cbd5e1', fontSize: 13, fontWeight: '500' },
});
