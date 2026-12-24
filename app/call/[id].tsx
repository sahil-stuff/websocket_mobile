import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  Platform,
  StatusBar,
  Image,
  PanResponder,
  Animated,
  Dimensions,
} from 'react-native';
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

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
const PIP_W = 120;
const PIP_H = 160;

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
  const chatName = params.chatName || 'Call';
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

  // Whether the PiP view is showing "self" (default) or swapped
  // swapped = false: remote is big, self is PiP
  // swapped = true: self is big, remote is PiP
  const [swapped, setSwapped] = useState(false);

  // Draggable PiP position
  const pipPosition = useRef(new Animated.ValueXY({
    x: SCREEN_W - PIP_W - 16,
    y: SCREEN_H - PIP_H - 180,
  })).current;

  // Track actual numeric position for bounds clamping
  const pipX = useRef(SCREEN_W - PIP_W - 16);
  const pipY = useRef(SCREEN_H - PIP_H - 180);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) =>
        Math.abs(gs.dx) > 4 || Math.abs(gs.dy) > 4,
      onPanResponderGrant: () => {
        pipPosition.setOffset({ x: pipX.current, y: pipY.current });
        pipPosition.setValue({ x: 0, y: 0 });
      },
      onPanResponderMove: Animated.event(
        [null, { dx: pipPosition.x, dy: pipPosition.y }],
        { useNativeDriver: false }
      ),
      onPanResponderRelease: (_, gs) => {
        pipPosition.flattenOffset();
        // Clamp to screen bounds
        const newX = Math.max(0, Math.min(SCREEN_W - PIP_W, pipX.current + gs.dx));
        const newY = Math.max(0, Math.min(SCREEN_H - PIP_H - 80, pipY.current + gs.dy));
        pipX.current = newX;
        pipY.current = newY;
        Animated.spring(pipPosition, {
          toValue: { x: newX, y: newY },
          useNativeDriver: false,
        }).start();
      },
    })
  ).current;

  const hasJoinedRef = useRef(false);

  // Auto-initiate or auto-join call (guard against duplicate joinCall on mode === 'accept')
  useEffect(() => {
    if (callStatus === 'idle') {
      if (mode === 'initiate' && recipientId) {
        hasJoinedRef.current = false;
        initiateCall(recipientId, type, id).catch(() => {});
      } else if (id && !hasJoinedRef.current) {
        hasJoinedRef.current = true;
        joinCall(id).catch(() => {
          hasJoinedRef.current = false;
        });
      }
    } else {
      hasJoinedRef.current = false;
    }
  }, [id, callStatus, mode, recipientId, type, initiateCall, joinCall]);

  // Navigate back when call ends/fails
  useEffect(() => {
    if (callStatus === 'ended' || callStatus === 'failed') {
      const timer = setTimeout(() => router.back(), 2000);
      return () => clearTimeout(timer);
    }
  }, [callStatus, router]);

  const participantsArray = Array.from(state.participants.values());
  const remoteParticipant = participantsArray[0] ?? null;

  const statusLabel =
    callStatus === 'connected'
      ? formatDuration(callDuration)
      : callStatus === 'ringing'
      ? 'Ringing...'
      : callStatus === 'connecting'
      ? 'Connecting...'
      : callStatus === 'ended'
      ? 'Call ended'
      : callStatus === 'failed'
      ? 'Call failed'
      : '';

  const getFullAvatarUrl = (url: string | undefined) => {
    if (!url) return null;
    if (url.startsWith('http')) return url;
    // Ensure leading slash so path becomes: https://server.com/avatars/file.jpg
    const path = url.startsWith('/') ? url : `/${url}`;
    return `${process.env.EXPO_PUBLIC_SOCKET_SERVER_URL || 'https://websocket-chat-app-docker.onrender.com'}${path}`;
  };

  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});
  const handleImageError = (key: string) => setImageErrors(prev => ({ ...prev, [key]: true }));

  // ── Video / Avatar renderers ─────────────────────────────────────────────

  /**
   * Render an RTCView stream OR a fallback avatar.
   * IMPORTANT: zOrder must match the container's GL layer, NOT which stream it is.
   *   - Background / big view → zOrder={0}
   *   - PiP / overlay view   → zOrder={1}
   *
   * @param videoOff  Pass true to force avatar display (camera disabled)
   */
  const renderStream = (
    stream: any,
    isLocal: boolean,
    label: string,
    zOrder: 0 | 1,
    avatarUri?: string | null,
    videoOff?: boolean,
  ) => {
    const initials = (label || 'U').substring(0, 2).toUpperCase();
    const key = isLocal ? 'self' : 'remote';
    const hasVideoTrack = typeof stream?.getVideoTracks === 'function' ? stream.getVideoTracks().length > 0 : type === 'video';
    const showVideo = Boolean(RTCView && stream && !videoOff && hasVideoTrack);

    return (
      <View style={{ flex: 1 }}>
        {showVideo ? (
          <RTCView
            streamURL={stream.toURL()}
            style={StyleSheet.absoluteFill}
            objectFit="cover"
            mirror={isLocal}
            zOrder={zOrder}
          />
        ) : (
          /* Avatar fallback — camera off or no stream */
          <View style={styles.avatarFallback}>
            {avatarUri && !imageErrors[key] ? (
              <Image
                source={{ uri: avatarUri }}
                style={styles.avatarImageLarge}
                onError={() => handleImageError(key)}
              />
            ) : (
              <View style={[styles.initialsCircleLarge2, isLocal && { backgroundColor: '#3b82f6' }]}>
                <Text style={styles.initialsTextLarge}>{initials}</Text>
              </View>
            )}
            <Text style={styles.participantLabel}>{label}</Text>
            {videoOff && (
              <View style={styles.camOffBadge}>
                <MaterialIcons name="videocam-off" size={14} color="#fff" />
                <Text style={styles.camOffText}>Camera off</Text>
              </View>
            )}
          </View>
        )}
        {/* Name overlay at bottom of video frame */}
        {showVideo && (
          <View style={styles.videoNameOverlay}>
            <Text style={styles.videoNameText} numberOfLines={1}>{label}</Text>
          </View>
        )}
      </View>
    );
  };


  // Determine what goes in the "big" (main) view and what goes in PiP.
  // Default (swapped=false): remote = big (zOrder 0), self = PiP (zOrder 1)
  // Swapped  (swapped=true):  self = big (zOrder 0), remote = PiP (zOrder 1)
  // zOrder is always tied to the CONTAINER, never to the stream identity.

  const hasRemote = !!remoteParticipant;
  const isConnected = callStatus === 'connected';

  // big view
  const selfAvatarUri = getFullAvatarUrl(currentUser?.avatar);
  const remoteAvatarUri = getFullAvatarUrl(avatarUrl);
  const bigStream    = swapped ? state.localStream              : remoteParticipant?.stream ?? null;
  const bigLabel     = swapped ? 'You'                          : remoteParticipant?.userName ?? chatName;
  const bigAvatarUri = swapped ? selfAvatarUri                  : remoteAvatarUri;
  const bigIsLocal   = swapped;
  // Remote camera off = remoteParticipant.isVideoOff; self camera off = isVideoOff
  const bigVideoOff  = swapped ? isVideoOff : (remoteParticipant?.isVideoOff ?? type !== 'video');

  // pip view
  const pipStream    = swapped ? remoteParticipant?.stream ?? null : state.localStream;
  const pipLabel     = swapped ? (remoteParticipant?.userName ?? chatName) : 'You';
  const pipAvatarUri = swapped ? remoteAvatarUri                : selfAvatarUri;
  const pipIsLocal   = !swapped;
  const pipVideoOff  = swapped ? (remoteParticipant?.isVideoOff ?? type !== 'video') : isVideoOff;
  const hasLocalVideo = typeof state.localStream?.getVideoTracks === 'function'
    ? state.localStream.getVideoTracks().length > 0
    : type === 'video';
  const showPip = Boolean(state.localStream && !isVideoOff && hasLocalVideo);

  const visibleRemoteAudioIds = new Set<string>();
  if (isConnected && remoteParticipant?.stream) {
    const remoteStream = remoteParticipant.stream;
    const remoteHasVideoTrack = typeof remoteStream?.getVideoTracks === 'function'
      ? remoteStream.getVideoTracks().length > 0
      : type === 'video';
    const remoteVideoVisible = swapped
      ? Boolean(RTCView && showPip && !pipVideoOff && remoteHasVideoTrack)
      : Boolean(RTCView && !bigVideoOff && remoteHasVideoTrack);
    if (remoteVideoVisible) {
      visibleRemoteAudioIds.add(remoteParticipant.userId);
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#090d16" />

      {RTCView &&
        participantsArray.map((p) =>
          p.stream && !visibleRemoteAudioIds.has(p.userId) ? (
            <RTCView
              key={`hidden-audio-${p.userId}`}
              streamURL={p.stream.toURL()}
              style={{ width: 1, height: 1, opacity: 0, position: 'absolute' }}
            />
          ) : null
        )}

      {/* ── BIG view (full-screen, always zOrder=0) ── */}
      {isConnected && hasRemote ? (
        <View style={StyleSheet.absoluteFill}>
          {renderStream(bigStream, bigIsLocal, bigLabel, 0, bigAvatarUri ?? undefined, bigVideoOff)}
        </View>
      ) : (
        /* Waiting / ringing state — show callee avatar + local self-preview */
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
      )}

      {/* ── PiP view (only shown when camera video is actually active, never blank in voice calls) ── */}
      {showPip && (
        <Animated.View
          style={[
            styles.pipContainer,
            { transform: pipPosition.getTranslateTransform() },
          ]}
          {...panResponder.panHandlers}
        >
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => setSwapped(s => !s)}
            style={{ flex: 1 }}
          >
            {renderStream(pipStream, pipIsLocal, pipLabel, 1, pipAvatarUri ?? undefined, pipVideoOff)}
            {/* Swap hint icon */}
            <View style={styles.pipSwapIcon}>
              <MaterialIcons name="swap-horiz" size={14} color="rgba(255,255,255,0.7)" />
            </View>
          </TouchableOpacity>
        </Animated.View>
      )}

      {/* ── Top Bar ── */}
      <View style={styles.topBar}>
        <TouchableOpacity onPress={leaveCall} style={styles.topBtn}>
          <Feather name="x" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={styles.topCenter}>
          <Text style={styles.callStatusText}>{statusLabel}</Text>
          <Text style={styles.chatNameText}>{chatName}</Text>
          {state.error ? <Text style={styles.errorText}>{state.error}</Text> : null}
        </View>
        {!isVideoOff && hasLocalVideo && (
          <TouchableOpacity onPress={switchCamera} style={styles.topBtn}>
            <Feather name="rotate-cw" size={22} color="#fff" />
          </TouchableOpacity>
        )}
      </View>

      {/* ── Bottom Controls ── */}
      <View style={styles.bottomControls}>
        <TouchableOpacity
          onPress={toggleSpeaker}
          style={[styles.controlBtn, isSpeakerOn && styles.controlBtnActive]}
        >
          <MaterialIcons
            name={isSpeakerOn ? 'volume-up' : 'volume-off'}
            size={24}
            color={isSpeakerOn ? '#000' : '#fff'}
          />
          <Text style={[styles.controlLabel, isSpeakerOn && { color: '#000' }]}>Speaker</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={toggleMute}
          style={[styles.controlBtn, isMuted && styles.controlBtnActive]}
        >
          <MaterialIcons
            name={isMuted ? 'mic-off' : 'mic'}
            size={24}
            color={isMuted ? '#000' : '#fff'}
          />
          <Text style={[styles.controlLabel, isMuted && { color: '#000' }]}>Mute</Text>
        </TouchableOpacity>

        {(!isVoiceChannel || type === 'video') && (
          <TouchableOpacity
            onPress={toggleVideo}
            style={[styles.controlBtn, isVideoOff && styles.controlBtnActive]}
          >
            <MaterialIcons
              name={isVideoOff ? 'videocam-off' : 'videocam'}
              size={24}
              color={isVideoOff ? '#000' : '#fff'}
            />
            <Text style={[styles.controlLabel, isVideoOff && { color: '#000' }]}>
              {isVideoOff ? 'Cam Off' : 'Video'}
            </Text>
          </TouchableOpacity>
        )}

        {!isVideoOff && hasLocalVideo && (
          <TouchableOpacity onPress={switchCamera} style={styles.controlBtn}>
            <MaterialIcons name="cameraswitch" size={24} color="#fff" />
            <Text style={styles.controlLabel}>Flip</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity onPress={leaveCall} style={styles.endCallBtn}>
          <MaterialIcons name="call-end" size={28} color="#fff" />
          <Text style={[styles.controlLabel, { color: '#fff' }]}>End</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#09080f' },

  // Waiting state
  waitingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  avatarOuterRing: {
    width: 180,
    height: 180,
    borderRadius: 90,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInnerRing: {
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: '#db2777',
    borderWidth: 4,
    borderColor: '#f8fafc',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  bigAvatar: { width: 170, height: 170, borderRadius: 85 },
  initialsCircleLarge: {
    backgroundColor: '#3b82f6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  initialsLargeText: { color: '#fff', fontSize: 64, fontWeight: 'bold' },
  callerName: { color: '#f8fafc', fontSize: 28, fontWeight: 'bold', marginTop: 12 },
  statusText: { color: '#94a3b8', fontSize: 16 },

  // Fallback avatar inside video pane
  avatarFallback: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    gap: 8,
  },
  avatarImage: { width: 80, height: 80, borderRadius: 40 },
  initialsCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#db2777',
    justifyContent: 'center',
    alignItems: 'center',
  },
  initialsText: { color: '#fff', fontSize: 28, fontWeight: 'bold' },
  participantLabel: { color: '#fff', fontSize: 14, fontWeight: '500' },

  // PiP
  pipContainer: {
    position: 'absolute',
    width: PIP_W,
    height: PIP_H,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#1e293b',
    borderWidth: 2,
    borderColor: '#3b82f6',
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    zIndex: 50,
  },
  pipLabel: {
    position: 'absolute',
    bottom: 6,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  pipLabelText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '600',
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  pipSwapIcon: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderRadius: 8,
    padding: 2,
  },

  // Top bar
  topBar: {
    position: 'absolute',
    top: Platform.OS === 'android' ? (StatusBar.currentHeight || 0) + 8 : 8,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 20,
  },
  topBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(15,23,42,0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  topCenter: { flex: 1, alignItems: 'center' },
  callStatusText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  chatNameText: { color: '#94a3b8', fontSize: 12, marginTop: 2 },
  errorText: { color: '#f87171', fontSize: 11, marginTop: 2 },

  // Bottom controls
  bottomControls: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 20,
    paddingBottom: Platform.OS === 'android' ? 24 : 32,
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: 'rgba(15,23,42,0.85)',
    zIndex: 20,
  },
  controlBtn: {
    alignItems: 'center',
    gap: 4,
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
  },
  controlBtnActive: { backgroundColor: '#f8fafc' },
  controlLabel: { color: '#cbd5e1', fontSize: 11, fontWeight: '500' },
  endCallBtn: {
    alignItems: 'center',
    gap: 4,
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#ef4444',
    justifyContent: 'center',
  },

  // Video name overlay (shown on top of active stream)
  videoNameOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'flex-start',
  },
  videoNameText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },

  // Camera-off badge
  camOffBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(239,68,68,0.8)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginTop: 6,
  },
  camOffText: { color: '#fff', fontSize: 11, fontWeight: '600' },

  // Larger avatar for video-off fallback in big view
  avatarImageLarge: { width: 110, height: 110, borderRadius: 55 },
  initialsCircleLarge2: {
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: '#db2777',
    justifyContent: 'center',
    alignItems: 'center',
  },
  initialsTextLarge: { color: '#fff', fontSize: 44, fontWeight: 'bold' },
});
