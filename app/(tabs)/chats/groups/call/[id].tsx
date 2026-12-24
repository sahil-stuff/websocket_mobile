import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, StatusBar,
  ActivityIndicator, Dimensions, Image
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDispatch, useSelector } from 'react-redux';
import { MaterialIcons } from '@expo/vector-icons';
import { RootState, AppDispatch } from '../../../../../src/store';
import { callEnded } from '../../../../../src/features/groups/groupSlice';
import { socketClient } from '../../../../../src/core/socket/socketClient';
import { getSocketServerUrl } from '../../../../../src/core/api/endpoints';
import { useToast } from '../../../../../src/context/ToastContext';
import {
  mediaDevices,
  RTCPeerConnection,
  RTCSessionDescription,
  RTCIceCandidate,
  RTCView,
  ICE_SERVERS,
  fetchIceServers,
  configureAudioMode,
  stopCallAudioMode,
  getLocalMediaStream,
  attachLocalTracks,
  drainIceCandidateQueue,
} from '../../../../../src/utils/webrtcHelper';

interface RemoteParticipant {
  userId: string;
  userName?: string;
  userAvatar?: string;
  stream?: any;
  isMuted?: boolean;
  isVideoOff?: boolean;
}

export default function GroupCallScreen() {
  const params = useLocalSearchParams<{ id: string; type: string; mode?: string; callId?: string }>();
  const id = params.id; // groupId
  const callType = (params.type === 'video' ? 'video' : 'audio') as 'audio' | 'video';
  const mode = params.mode || 'initiate';

  const dispatch = useDispatch<AppDispatch>();
  const router = useRouter();
  const { showInfo, showError } = useToast();

  const currentUser = useSelector((s: RootState) => s.auth.user);
  const group = useSelector((s: RootState) => s.groups.currentGroup);

  const [status, setStatus] = useState<'connecting' | 'ringing' | 'connected' | 'ended'>('connecting');
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(callType === 'audio');
  const [isSpeaker, setIsSpeaker] = useState(true);
  const [localStream, setLocalStream] = useState<any>(null);
  const [remoteParticipants, setRemoteParticipants] = useState<Map<string, RemoteParticipant>>(new Map());
  const [callId, setCallId] = useState<string | null>(params.callId || null);
  const [duration, setDuration] = useState(0);

  const durationTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const callTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const peerConnections = useRef<Map<string, any>>(new Map());
  const iceCandidateQueue = useRef<Map<string, any[]>>(new Map());
  const iceServersRef = useRef<{ iceServers: any[] }>(ICE_SERVERS);
  const iceRestartAttemptedRef = useRef<Set<string>>(new Set());
  const localStreamRef = useRef<any>(null);
  const isHost = mode !== 'accept' && !params.callId;
  const callIdRef = useRef<string | null>(params.callId || null);
  const isJoinedRef = useRef(false);
  const hasLeftOrEndedRef = useRef(false);

  // ─── Avatar URL Helper ──────────────────────────────────────────────────────
  const resolveAvatar = (path?: string | null): string | undefined => {
    if (!path) return undefined;
    if (path.startsWith('http')) return path;
    const serverUrl = getSocketServerUrl();
    return `${serverUrl}/${path.startsWith('/') ? path.slice(1) : path}`;
  };

  // ─── Get or Create PeerConnection Helper ────────────────────────────────────
  const getOrCreatePC = useCallback((remoteUserId: string) => {
    if (!RTCPeerConnection) return null;
    let pc = peerConnections.current.get(remoteUserId);
    if (!pc) {
      pc = new RTCPeerConnection(iceServersRef.current || ICE_SERVERS);

      pc.onicecandidate = (event: any) => {
        if (event.candidate) {
          const socket = socketClient.getSocket();
          socket?.emit('group:call:ice-candidate', {
            groupId: id,
            candidate: event.candidate.toJSON(),
            to: remoteUserId,
          });
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
          setStatus('connected');
        } else if (pc.iceConnectionState === 'failed' && !iceRestartAttemptedRef.current.has(remoteUserId)) {
          iceRestartAttemptedRef.current.add(remoteUserId);
          try {
            pc.restartIce?.();
            if (pc.localDescription?.type === 'offer') {
              (async () => {
                try {
                  const offer = await pc.createOffer({ iceRestart: true });
                  await pc.setLocalDescription(offer);
                  socketClient.getSocket()?.emit('group:call:offer', {
                    groupId: id,
                    offer,
                    to: remoteUserId,
                  });
                } catch (restartErr) {
                  console.warn('[GroupCall] ICE restart re-offer failed:', restartErr);
                }
              })();
            }
          } catch (e) {
            console.warn('[GroupCall] restartIce error:', e);
          }
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setStatus('connected');
        }
      };

      pc.ontrack = (event: any) => {
        const incomingStream = (event.streams && event.streams[0]) ? event.streams[0] : null;
        const incomingTrack = event.track;

        setRemoteParticipants(prev => {
          const map = new Map(prev);
          const existing = map.get(remoteUserId) || { userId: remoteUserId };
          let stream = existing.stream || incomingStream;

          if (!stream && incomingTrack) {
            try {
              const MediaStream = require('react-native-webrtc').MediaStream;
              stream = new MediaStream([incomingTrack]);
            } catch (e) {}
          } else if (stream && incomingTrack && typeof stream.addTrack === 'function') {
            try {
              const existingTracks = typeof stream.getTracks === 'function' ? stream.getTracks() : [];
              if (!existingTracks.some((t: any) => t.id === incomingTrack.id)) {
                stream.addTrack(incomingTrack);
              }
            } catch (e) {}
          }

          map.set(remoteUserId, {
            ...existing,
            stream: stream || incomingStream,
          });
          return map;
        });
        setStatus('connected');
      };

      if (localStreamRef.current) {
        attachLocalTracks(pc, localStreamRef.current);
      }

      peerConnections.current.set(remoteUserId, pc);
    }
    return pc;
  }, [id]);

  // ─── Navigation Helper ─────────────────────────────────────────────────────
  const safeGoBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(`/(tabs)/chats/groups/${id}` as any);
    }
  }, [id, router]);

  // ─── Cleanup ───────────────────────────────────────────────────────────────
  const cleanup = useCallback(() => {
    if (durationTimer.current) clearInterval(durationTimer.current);
    if (callTimeout.current) clearTimeout(callTimeout.current);
    stopCallAudioMode();

    if (localStreamRef.current) {
      try { localStreamRef.current.getTracks().forEach((t: any) => t.stop()); } catch {}
      localStreamRef.current = null;
    }
    setLocalStream(null);

    peerConnections.current.forEach(pc => { try { pc.close(); } catch {} });
    peerConnections.current.clear();
    iceCandidateQueue.current.clear();
    iceRestartAttemptedRef.current.clear();
  }, []);

  // ─── Lifecycle & Socket Event Subscriptions ────────────────────────────────
  useEffect(() => {
    const socket = socketClient.getSocket();
    if (!socket) {
      showError('Not connected to server. Please try again.');
      safeGoBack();
      return;
    }

    let isMounted = true;

    // 1. Group Call Initiated (Received by caller)
    const onInitiated = (data: any) => {
      const cid = data.callId || data.callID;
      setCallId(cid);
      callIdRef.current = cid;
      setStatus('ringing');

      if (!isJoinedRef.current) {
        isJoinedRef.current = true;
        socket.emit('group:call:join', { groupId: id, callId: cid, callType });
      }
    };

    // 2. Participants Roster (Received when joiner enters call)
    const onParticipants = async (data: any) => {
      if (callTimeout.current) clearTimeout(callTimeout.current);

      const roster = data.participants || [];
      setRemoteParticipants(prev => {
        const map = new Map(prev);
        roster.forEach((p: any) => {
          if (p.userId !== currentUser?._id && !map.has(p.userId)) {
            map.set(p.userId, { userId: p.userId, userName: p.userName, userAvatar: p.userAvatar });
          }
        });
        return map;
      });

      // Create WebRTC Offer for each existing participant in the roster
      for (const p of roster) {
        if (p.userId === currentUser?._id) continue;
        try {
          const pc = getOrCreatePC(p.userId);
          if (pc) {
            if (localStreamRef.current) {
              attachLocalTracks(pc, localStreamRef.current);
            }
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            socket.emit('group:call:offer', { groupId: id, offer, to: p.userId });
          }
        } catch (e) {
          console.warn('[GroupCall] Error creating offer for participant:', p.userId, e);
        }
      }
    };

    // 3. User Joined
    const onUserJoined = (data: any) => {
      if (callTimeout.current) clearTimeout(callTimeout.current);
      const remoteUserId = data.userId || data.user?._id;
      if (!remoteUserId || remoteUserId === currentUser?._id) return;

      setRemoteParticipants(prev => {
        const map = new Map(prev);
        if (!map.has(remoteUserId)) {
          map.set(remoteUserId, {
            userId: remoteUserId,
            userName: data.userName || data.name || 'Participant',
            userAvatar: data.userAvatar || data.avatar,
          });
        }
        return map;
      });
      getOrCreatePC(remoteUserId);
    };

    // 4. Offer Handler
    const onOffer = async (data: any) => {
      const from = data.from;
      if (!from || from === currentUser?._id) return;
      try {
        const pc = getOrCreatePC(from);
        if (pc && RTCSessionDescription) {
          if (localStreamRef.current) {
            attachLocalTracks(pc, localStreamRef.current);
          }
          await pc.setRemoteDescription(new RTCSessionDescription(data.offer));

          // Drain queued ICE candidates
          const queued = iceCandidateQueue.current.get(from) || [];
          iceCandidateQueue.current.set(from, []);
          await drainIceCandidateQueue(pc, queued);

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('group:call:answer', { groupId: id, answer, to: from });
          setStatus('connected');
        }
      } catch (e) {
        console.warn('[GroupCall] Error handling offer from:', from, e);
      }
    };

    // 5. Answer Handler
    const onAnswer = async (data: any) => {
      const from = data.from;
      if (!from || from === currentUser?._id) return;
      try {
        const pc = peerConnections.current.get(from);
        if (pc && RTCSessionDescription) {
          await pc.setRemoteDescription(new RTCSessionDescription(data.answer));

          // Drain queued ICE candidates
          const queued = iceCandidateQueue.current.get(from) || [];
          iceCandidateQueue.current.set(from, []);
          await drainIceCandidateQueue(pc, queued);

          setStatus('connected');
        }
      } catch (e) {
        console.warn('[GroupCall] Error handling answer from:', from, e);
      }
    };

    // 6. ICE Candidate Handler
    const onIceCandidate = async (data: any) => {
      const from = data.from;
      if (!from || from === currentUser?._id || !RTCIceCandidate) return;
      const pc = peerConnections.current.get(from);
      if (pc && pc.remoteDescription) {
        try { await pc.addIceCandidate(new RTCIceCandidate(data.candidate)); } catch {}
        const queued = iceCandidateQueue.current.get(from) || [];
        if (queued.length > 0) {
          iceCandidateQueue.current.set(from, []);
          await drainIceCandidateQueue(pc, queued);
        }
      } else {
        const queue = iceCandidateQueue.current.get(from) || [];
        queue.push(data.candidate);
        iceCandidateQueue.current.set(from, queue);
      }
    };

    // 7. User Left Handler
    const onUserLeft = (data: any) => {
      const leftId = data.userId || data.user?._id;
      if (!leftId) return;
      setRemoteParticipants(prev => {
        const map = new Map(prev);
        map.delete(leftId);
        return map;
      });
      const pc = peerConnections.current.get(leftId);
      if (pc) {
        try { pc.close(); } catch {}
        peerConnections.current.delete(leftId);
      }
    };

    // 8. Toggled Audio/Video Handlers
    const onAudioToggled = (data: any) => {
      const uid = data.userId;
      setRemoteParticipants(prev => {
        const map = new Map(prev);
        const p = map.get(uid);
        if (p) map.set(uid, { ...p, isMuted: !data.enabled });
        return map;
      });
    };

    const onVideoToggled = (data: any) => {
      const uid = data.userId;
      setRemoteParticipants(prev => {
        const map = new Map(prev);
        const p = map.get(uid);
        if (p) map.set(uid, { ...p, isVideoOff: !data.enabled });
        return map;
      });
    };

    // 9. Call Ended Handler
    const onCallEnded = () => {
      hasLeftOrEndedRef.current = true;
      cleanup();
      setStatus('ended');
      dispatch(callEnded({}));
      setTimeout(() => safeGoBack(), 1200);
    };

    // Register event listeners
    socket.on('group:call:initiated', onInitiated);
    socket.on('group:call:participants', onParticipants);
    socket.on('group:call:user-joined', onUserJoined);
    socket.on('group:call:member-joined', onUserJoined);
    socket.on('group:call:offer', onOffer);
    socket.on('group:call:answer', onAnswer);
    socket.on('group:call:ice-candidate', onIceCandidate);
    socket.on('group:call:user-left', onUserLeft);
    socket.on('group:call:audio-toggled', onAudioToggled);
    socket.on('group:call:video-toggled', onVideoToggled);
    socket.on('group:call:ended', onCallEnded);
    socket.on('group:call:ring-cancelled', onCallEnded);

    // GUARANTEED SEQUENCED INITIALIZATION:
    // 1. Setup Audio Mode
    // 2. Acquire Local Media
    // 3. Emit Join/Initiate to Server
    (async () => {
      const [iceConfig] = await Promise.all([
        fetchIceServers(),
        configureAudioMode(isSpeaker, callType),
      ]);
      iceServersRef.current = iceConfig;
      const { stream, isVideoOff: camOff } = await getLocalMediaStream(callType);

      if (!isMounted) return;

      if (stream) {
        localStreamRef.current = stream;
        setLocalStream(stream);
        setIsCameraOff(camOff);

        // Attach tracks to any PCs that might have been initialized
        peerConnections.current.forEach(pc => attachLocalTracks(pc, stream));
      }

      if (mode === 'accept' || params.callId) {
        // Acceptor joining an existing call
        isJoinedRef.current = true;
        socket.emit('group:call:join', { groupId: id, callId: params.callId, callType });
      } else {
        // Initiator starting a call
        socket.emit('group:call:initiate', { groupId: id, callType });
      }

      // Timeout after 60s if no participants join
      callTimeout.current = setTimeout(() => {
        if (peerConnections.current.size === 0) {
          showInfo('No one joined the call.');
          endCall();
        }
      }, 60000);
    })();

    return () => {
      isMounted = false;
      if (!hasLeftOrEndedRef.current) {
        hasLeftOrEndedRef.current = true;
        socket.emit('group:call:leave', { groupId: id, callId: callIdRef.current });
      }
      cleanup();
      socket.off('group:call:initiated', onInitiated);
      socket.off('group:call:participants', onParticipants);
      socket.off('group:call:user-joined', onUserJoined);
      socket.off('group:call:member-joined', onUserJoined);
      socket.off('group:call:offer', onOffer);
      socket.off('group:call:answer', onAnswer);
      socket.off('group:call:ice-candidate', onIceCandidate);
      socket.off('group:call:user-left', onUserLeft);
      socket.off('group:call:audio-toggled', onAudioToggled);
      socket.off('group:call:video-toggled', onVideoToggled);
      socket.off('group:call:ended', onCallEnded);
      socket.off('group:call:ring-cancelled', onCallEnded);
    };
  }, [id, mode, params.callId, currentUser?._id, getOrCreatePC, safeGoBack, cleanup, dispatch]);

  // Duration timer when connected
  useEffect(() => {
    if (status === 'connected') {
      durationTimer.current = setInterval(() => setDuration(d => d + 1), 1000);
    } else {
      if (durationTimer.current) clearInterval(durationTimer.current);
    }
    return () => { if (durationTimer.current) clearInterval(durationTimer.current); };
  }, [status]);

  // ─── Actions ───────────────────────────────────────────────────────────────
  const endCall = () => {
    hasLeftOrEndedRef.current = true;
    const socket = socketClient.getSocket();
    if (socket) {
      if (isHost && callIdRef.current) {
        socket.emit('group:call:end', { groupId: id, callId: callIdRef.current });
      } else {
        socket.emit('group:call:leave', { groupId: id, callId: callIdRef.current });
      }
    }
    cleanup();
    dispatch(callEnded({}));
    safeGoBack();
  };

  const toggleMute = () => {
    if (localStreamRef.current) {
      try {
        const tracks = typeof localStreamRef.current.getAudioTracks === 'function'
          ? localStreamRef.current.getAudioTracks()
          : [];
        const track = tracks[0];
        if (track) {
          track.enabled = !track.enabled;
          const muted = !track.enabled;
          setIsMuted(muted);
          socketClient.getSocket()?.emit('group:call:toggle-audio', { groupId: id, enabled: track.enabled });
        }
      } catch {}
    }
  };

  const toggleCamera = () => {
    if (localStreamRef.current) {
      try {
        const tracks = typeof localStreamRef.current.getVideoTracks === 'function'
          ? localStreamRef.current.getVideoTracks()
          : [];
        const track = tracks[0];
        if (track) {
          track.enabled = !track.enabled;
          const off = !track.enabled;
          setIsCameraOff(off);
          socketClient.getSocket()?.emit('group:call:toggle-video', { groupId: id, enabled: track.enabled });
        }
      } catch {}
    }
  };

  const toggleSpeaker = async () => {
    const newSpeaker = !isSpeaker;
    setIsSpeaker(newSpeaker);
    await configureAudioMode(newSpeaker, callType);
  };

  const switchCamera = () => {
    if (localStreamRef.current && mediaDevices) {
      try {
        const tracks = typeof localStreamRef.current.getVideoTracks === 'function'
          ? localStreamRef.current.getVideoTracks()
          : [];
        if (tracks[0] && typeof tracks[0]._switchCamera === 'function') {
          tracks[0]._switchCamera();
        }
      } catch (e) {
        console.warn('[GroupCall] switchCamera error:', e);
      }
    }
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const statusLabel = () => {
    if (status === 'connecting') return 'Connecting...';
    if (status === 'ringing') return 'Ringing...';
    if (status === 'connected') return formatDuration(duration);
    return 'Call ended';
  };

  // Build array of all participants for grid: [Local User, ...Remote Participants]
  const remoteList = Array.from(remoteParticipants.values());

  const renderLocalTile = () => (
    <View style={s.tile} key="local-tile">
      {localStream && !isCameraOff && RTCView ? (
        <RTCView
          streamURL={localStream.toURL()}
          style={StyleSheet.absoluteFillObject}
          objectFit="cover"
          mirror={true}
        />
      ) : (
        <View style={s.avatarPlaceholder}>
          {currentUser?.avatar ? (
            <Image source={{ uri: resolveAvatar(currentUser.avatar) }} style={s.avatarImg} />
          ) : (
            <View style={s.avatarCircle}>
              <Text style={s.avatarText}>{(currentUser?.name || 'Y')[0].toUpperCase()}</Text>
            </View>
          )}
        </View>
      )}

      <View style={s.tileOverlay}>
        <Text style={s.participantName} numberOfLines={1}>
          {currentUser?.name || 'You'} (You)
        </Text>
        {isMuted && (
          <View style={s.mutedBadge}>
            <MaterialIcons name="mic-off" size={12} color="#ef4444" />
          </View>
        )}
      </View>
    </View>
  );

  const renderRemoteTile = (p: RemoteParticipant) => {
    const hasVideoTrack = typeof p.stream?.getVideoTracks === 'function'
      ? p.stream.getVideoTracks().length > 0
      : callType === 'video';
    const showVideo = Boolean(p.stream && !p.isVideoOff && hasVideoTrack && RTCView);

    return (
      <View style={s.tile} key={p.userId}>
        {showVideo ? (
          <RTCView
            streamURL={p.stream.toURL()}
            style={StyleSheet.absoluteFillObject}
            objectFit="cover"
          />
        ) : (
          <>
            {p.stream && RTCView && (
              <RTCView
                streamURL={p.stream.toURL()}
                style={{ width: 1, height: 1, opacity: 0, position: 'absolute' }}
              />
            )}
            <View style={s.avatarPlaceholder}>
              {p.userAvatar ? (
                <Image source={{ uri: resolveAvatar(p.userAvatar) }} style={s.avatarImg} />
              ) : (
                <View style={s.avatarCircle}>
                  <Text style={s.avatarText}>{(p.userName || '?')[0].toUpperCase()}</Text>
                </View>
              )}
            </View>
          </>
        )}

        <View style={s.tileOverlay}>
          <Text style={s.participantName} numberOfLines={1}>
            {p.userName || 'Participant'}
          </Text>
          {p.isMuted && (
            <View style={s.mutedBadge}>
              <MaterialIcons name="mic-off" size={12} color="#ef4444" />
            </View>
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>

        {/* Top Header */}
        <View style={s.topBar}>
          <View style={s.groupInfo}>
            <View style={s.groupAvatar}>
              <Text style={s.groupAvatarText}>{(group?.name || 'G')[0].toUpperCase()}</Text>
            </View>
            <View>
              <Text style={s.groupName}>{group?.name || 'Group Call'}</Text>
              <View style={s.statusRow}>
                {status === 'connecting' && (
                  <ActivityIndicator size="small" color="#64748b" style={{ marginRight: 6 }} />
                )}
                <Text style={[s.statusText, status === 'connected' && s.statusTextActive]}>
                  {statusLabel()}
                </Text>
                {callType === 'video'
                  ? <MaterialIcons name="videocam" size={14} color="#3b82f6" style={{ marginLeft: 6 }} />
                  : <MaterialIcons name="call" size={14} color="#22c55e" style={{ marginLeft: 6 }} />}
              </View>
            </View>
          </View>
        </View>

        {/* Video Grid */}
        <View style={s.gridContainer}>
          <View style={s.grid}>
            {renderLocalTile()}
            {remoteList.map(p => renderRemoteTile(p))}
          </View>
        </View>

        {/* Control Bar */}
        <View style={s.controlBar}>
          <TouchableOpacity
            style={[s.controlBtn, isSpeaker && s.controlBtnActive]}
            onPress={toggleSpeaker}
          >
            <MaterialIcons
              name={isSpeaker ? 'volume-up' : 'volume-off'}
              size={24}
              color={isSpeaker ? '#000' : '#f1f5f9'}
            />
            <Text style={[s.controlLabel, isSpeaker && { color: '#000' }]}>Speaker</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[s.controlBtn, isMuted && s.controlBtnActive]}
            onPress={toggleMute}
          >
            <MaterialIcons
              name={isMuted ? 'mic-off' : 'mic'}
              size={24}
              color={isMuted ? '#000' : '#f1f5f9'}
            />
            <Text style={[s.controlLabel, isMuted && { color: '#000' }]}>Mute</Text>
          </TouchableOpacity>

          {callType === 'video' && (
            <TouchableOpacity
              style={[s.controlBtn, isCameraOff && s.controlBtnActive]}
              onPress={toggleCamera}
            >
              <MaterialIcons
                name={isCameraOff ? 'videocam-off' : 'videocam'}
                size={24}
                color={isCameraOff ? '#000' : '#f1f5f9'}
              />
              <Text style={[s.controlLabel, isCameraOff && { color: '#000' }]}>
                {isCameraOff ? 'Cam Off' : 'Video'}
              </Text>
            </TouchableOpacity>
          )}

          {callType === 'video' && !isCameraOff && (
            <TouchableOpacity style={s.controlBtn} onPress={switchCamera}>
              <MaterialIcons name="cameraswitch" size={24} color="#f1f5f9" />
              <Text style={s.controlLabel}>Flip</Text>
            </TouchableOpacity>
          )}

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
    paddingHorizontal: 20, paddingVertical: 14,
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

  gridContainer: { flex: 1, padding: 12 },
  grid: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    alignItems: 'stretch',
    justifyContent: 'center',
  },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 180,
    backgroundColor: 'rgba(15,23,42,0.9)',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    position: 'relative',
  },
  avatarPlaceholder: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0f172a',
  },
  avatarImg: { width: 72, height: 72, borderRadius: 36 },
  avatarCircle: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: 'rgba(13,89,242,0.2)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: 'rgba(13,89,242,0.4)',
  },
  avatarText: { color: '#0d59f2', fontWeight: '700', fontSize: 28 },

  tileOverlay: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  participantName: { color: '#fff', fontSize: 12, fontWeight: '600', flex: 1 },
  mutedBadge: {
    backgroundColor: 'rgba(239,68,68,0.2)',
    padding: 3,
    borderRadius: 6,
  },

  controlBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly',
    paddingVertical: 18, paddingHorizontal: 16,
    borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.06)',
    backgroundColor: 'rgba(9,13,22,0.95)',
  },
  controlBtn: {
    alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 20, paddingVertical: 12, paddingHorizontal: 16, minWidth: 65,
  },
  controlBtnActive: { backgroundColor: '#f8fafc' },
  controlBtnRed: { backgroundColor: 'rgba(239,68,68,0.12)' },
  controlLabel: { color: '#94a3b8', fontSize: 11, fontWeight: '500' },
  endCallBtn: {
    alignItems: 'center', gap: 6,
    backgroundColor: '#ef4444', borderRadius: 20,
    paddingVertical: 12, paddingHorizontal: 20, minWidth: 75,
    shadowColor: '#ef4444', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5, shadowRadius: 10, elevation: 8,
  },
  endCallLabel: { color: '#fff', fontSize: 11, fontWeight: '700' },
});
