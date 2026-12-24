import { useState, useCallback, useRef, useEffect } from 'react';
import { socketClient } from '../core/socket/socketClient';
import { ENDPOINTS } from '../core/api/endpoints';
import { axiosClient } from '../core/api/axiosClient';
import { useSelector } from 'react-redux';
import { RootState } from '../store';
import { Audio } from 'expo-av';

import {
  mediaDevices,
  RTCPeerConnection,
  RTCSessionDescription,
  RTCIceCandidate,
  ICE_SERVERS,
  fetchIceServers,
  configureAudioMode,
  stopCallAudioMode,
  getLocalMediaStream,
  attachLocalTracks,
  drainIceCandidateQueue,
} from '../utils/webrtcHelper';

export type CallRole = 'host' | 'co-host' | 'speaker' | 'listener';

export interface StrictCallMatchContext {
  isVoiceChannel: boolean;
  activeCallId: string | null;
  initialCallId: string | null;
  recipientId: string | null;
}

export interface StrictCallMatchEvent {
  eventCallId?: string;
  fromUser?: string;
  channelId?: string;
  roomId?: string;
  channel?: { _id?: string; id?: string } | string;
}

/**
 * Pure helper to strictly match incoming socket events to the active call.
 * - Voice channels: match only if channelId (or channel._id / roomId) matches activeCallId.
 * - 1:1 calls: if eventCallId provided, it MUST match activeCallId OR initialCallId (never fall back to fromUser).
 * - 1:1 calls: if eventCallId absent, match only if fromUser matches recipientId.
 * - NEVER return true when both eventCallId and fromUser are missing.
 */
export function isStrictCallMatch(
  context: StrictCallMatchContext,
  event: StrictCallMatchEvent
): boolean {
  if (context.isVoiceChannel) {
    const resolvedChannelId =
      event.channelId ||
      (typeof event.channel === 'object' ? event.channel?._id : undefined) ||
      event.roomId;
    return Boolean(resolvedChannelId && context.activeCallId && resolvedChannelId === context.activeCallId);
  }
  if (event.eventCallId !== undefined) {
    return Boolean(
      event.eventCallId &&
      (event.eventCallId === context.activeCallId || event.eventCallId === context.initialCallId)
    );
  }
  if (event.fromUser !== undefined) {
    return Boolean(event.fromUser && context.recipientId && event.fromUser === context.recipientId);
  }
  return false;
}

export interface CallParticipant {
  userId: string;
  userName: string;
  avatar?: string;
  stream?: any;
  hasVideo: boolean;
  hasAudio: boolean;
  isMuted: boolean;
  isVideoOff: boolean;
  role?: CallRole;
  position?: { x: number; y: number };
  volume?: number;
}

export interface UseCallManagerReturn {
  // Raw state
  state: {
    callId: string | null;
    callType: 'audio' | 'video';
    status: 'idle' | 'connecting' | 'ringing' | 'connected' | 'ended' | 'failed';
    localStream: any | null;
    participants: Map<string, CallParticipant>;
    error: string | null;
  };
  // Convenience aliases used by call screen
  callStatus: 'idle' | 'connecting' | 'ringing' | 'connected' | 'ended' | 'failed';
  callDuration: number;
  formatDuration: (s: number) => string;
  isMuted: boolean;
  isVideoOff: boolean;
  isSpeakerOn: boolean;
  // Actions
  initiateCall: (recipientId: string, callType: 'audio' | 'video', chatId?: string) => Promise<void>;
  joinCall: (callId: string, role?: CallRole) => Promise<void>;
  leaveCall: () => Promise<void>;
  endCall: () => Promise<void>;
  toggleMute: () => void;
  toggleVideo: () => void;
  toggleSpeaker: () => void;
  switchCamera: () => void;
  clearError: () => void;
  changeRole: (newRole: CallRole) => Promise<void>;
  updateParticipantRole: (targetUserId: string, newRole: CallRole) => void;
  updateParticipantMute: (targetUserId: string, isMuted: boolean) => void;
  kickParticipant: (targetUserId: string) => void;
  role: CallRole;
  moveTo?: (x: number, y: number) => void;
}



export const useCallManager = (callId?: string, callType?: string, isVoiceChannel: boolean = false, initialRole: CallRole = 'speaker', roomMode: 'STANDARD' | 'SPATIAL' = 'STANDARD'): UseCallManagerReturn => {
  const currentUser = useSelector((state: RootState) => state.auth.user);
  const [callState, setCallState] = useState<{
    callId: string | null;
    callType: 'audio' | 'video';
    status: 'idle' | 'connecting' | 'ringing' | 'connected' | 'ended' | 'failed';
    localStream: any | null;
    participants: Map<string, CallParticipant>;
    error: string | null;
    duration: number;
    isMuted: boolean;
    isVideoOff: boolean;
    isSpeakerOn: boolean;
    role: CallRole;
    localPosition: { x: number; y: number };
  }>({
    callId: callId || null,
    callType: (callType as 'audio' | 'video') || 'video',
    status: 'idle',
    localStream: null,
    participants: new Map(),
    error: null,
    duration: 0,
    isMuted: false,
    isVideoOff: (callType || 'video') !== 'video',
    isSpeakerOn: false,
    role: initialRole,
    localPosition: { x: 0, y: 0 },
  });

  const peerConnections = useRef<Map<string, any>>(new Map());
  const durationInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  // Ref to always hold the latest callId without stale closures in socket handlers
  const callIdRef = useRef<string | null>(callId || null);
  const initialCallIdRef = useRef<string | null>(callId || null);
  const localStreamRef = useRef<any | null>(null);
  const recipientIdRef = useRef<string | null>(null);
  // Queue ICE candidates that arrive before remoteDescription is set
  const iceCandidateQueue = useRef<Map<string, any[]>>(new Map());
  const iceServersRef = useRef<{ iceServers: any[] }>(ICE_SERVERS);
  const iceRestartAttemptedRef = useRef<Set<string>>(new Set());
  const durationStartedRef = useRef<boolean>(false);
  // Socket listeners bound to current socket instance — re-bound on reconnect
  const boundListenersRef = useRef<Set<{ event: string; handler: (...args: any[]) => void }>>(new Set());

  // Helper to verify if an incoming socket event belongs to this active call
  const isCallMatch = (eventCallId?: string, fromUser?: string): boolean => {
    return isStrictCallMatch(
      {
        isVoiceChannel,
        activeCallId: callIdRef.current,
        initialCallId: initialCallIdRef.current,
        recipientId: recipientIdRef.current,
      },
      // For voice channels, isStrictCallMatch expects channelId property
      isVoiceChannel ? { channelId: eventCallId, fromUser } : { eventCallId, fromUser }
    );
  };

  // ─── Duration timer ──────────────────────────────────────────────────────
  const startDurationTimer = useCallback(() => {
    if (durationStartedRef.current && durationInterval.current) return;
    durationStartedRef.current = true;
    if (durationInterval.current) clearInterval(durationInterval.current);
    durationInterval.current = setInterval(() => {
      setCallState(prev => ({ ...prev, duration: prev.duration + 1 }));
    }, 1000);
  }, []);

  const formatDuration = useCallback((seconds: number): string => {
    const mins = Math.floor(seconds / 60).toString().padStart(2, '0');
    const secs = (seconds % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  }, []);

  // ─── Cleanup ─────────────────────────────────────────────────────────────
  const cleanup = useCallback(() => {
    durationStartedRef.current = false;
    if (durationInterval.current) {
      clearInterval(durationInterval.current);
      durationInterval.current = null;
    }
    stopCallAudioMode?.();
    if (localStreamRef.current) {
      try { localStreamRef.current.getTracks().forEach((t: any) => t.stop()); } catch {}
      localStreamRef.current = null;
    }
    // Stop all local media tracks AND nullify the stream in state
    setCallState(prev => {
      if (prev.localStream) {
        try { prev.localStream.getTracks().forEach((t: any) => t.stop()); } catch {}
      }
      // Stop remote participant stream tracks safely
      if (prev.participants) {
        prev.participants.forEach((participant: any) => {
          if (participant.stream && typeof participant.stream.getTracks === 'function') {
            try {
              participant.stream.getTracks().forEach((t: any) => t.stop());
            } catch {}
          }
        });
      }
      // Clear participants Map and nullify localStream
      return { ...prev, localStream: null, participants: new Map() };
    });
    peerConnections.current.forEach(pc => { try { pc.close(); } catch {} });
    peerConnections.current.clear();
    iceCandidateQueue.current.clear();
    iceRestartAttemptedRef.current.clear();
    callIdRef.current = null;
    initialCallIdRef.current = null;
    recipientIdRef.current = null;
  }, []);

  useEffect(() => {
    return () => cleanup();
  }, [cleanup]);

  // ─── Socket events — lifecycle & reconnect-safe ────────────────────────────────
  useEffect(() => {
    const boundListeners = boundListenersRef.current;
    let activeSocket: any = null;

    const bindOn = (targetSocket: any, event: string, handler: (...args: any[]) => void) => {
      targetSocket.on(event, handler);
      boundListeners.add({ event, handler });
    };

    const handleUserJoined = (data: any) => {
      const uid = data.userId || data.user?._id || data.user?.id || (typeof data.user === 'string' ? data.user : null);
      if (!isCallMatch(data?.channelId || data?.callId, uid || undefined)) return;
      const uName = data.userName || data.user?.name || data.user?.displayName || data.user?.handle || 'Participant';
      const uAvatar = data.avatar || data.avatarUrl || data.user?.avatar || data.user?.avatarUrl;
      const uRole = data.role || data.user?.role || 'speaker';

      if (!uid || uid === currentUser?._id) return;

      setCallState(prev => {
        const p = new Map(prev.participants);
        if (!p.has(uid)) {
          p.set(uid, {
            userId: uid,
            userName: uName,
            avatar: uAvatar,
            hasVideo: true,
            hasAudio: true,
            isMuted: false,
            isVideoOff: false,
            role: uRole
          });
        } else {
          const existing = p.get(uid)!;
          p.set(uid, { ...existing, userName: uName, avatar: uAvatar || existing.avatar, role: uRole });
        }
        return { ...prev, participants: p };
      });

      // Perfect negotiation: only the side with lexicographically greater userId sends the offer.
      // This prevents offer collision when the backend sends voice:user-joined to both sides.
      const myId = currentUser?._id || '';
      const imPolite = myId > uid; // impolite = offer-maker, polite = answerer

      if (RTCPeerConnection && !peerConnections.current.has(uid)) {
        const pc = getOrCreatePC(uid);
        if (pc && imPolite) {
          (async () => {
            try {
              attachLocalTracks(pc, localStreamRef.current);
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              const targetCallId = callIdRef.current || callState.callId;
              // Get fresh socket for emit (may have reconnected)
              const currentSocket = socketClient.getSocket();
              if (currentSocket && targetCallId) {
                if (isVoiceChannel) {
                  currentSocket.emit('voice:offer', { channelId: targetCallId, offer, targetUserId: uid });
                } else {
                  currentSocket.emit('call:offer', { callId: targetCallId, offer, to: uid });
                }
              }
            } catch (err) {
              console.warn('[CallManager] Error creating WebRTC offer for peer:', uid, err);
            }
          })();
        }
      }
    };

    const handleUserLeft = (data: any) => {
      const uid = data.userId || data.user?._id || data.user?.id || (typeof data.user === 'string' ? data.user : null);
      if (!uid || !isCallMatch(data?.channelId || data?.callId, uid)) return;
      setCallState(prev => {
        const p = new Map(prev.participants);
        p.delete(uid);
        return { ...prev, participants: p };
      });
      const pc = peerConnections.current.get(uid);
      if (pc) { try { pc.close(); } catch {} peerConnections.current.delete(uid); }
    };

    const handleRoleUpdated = (data: any) => {
      if (!isCallMatch(data?.channelId || data?.callId, data?.userId || data?.targetUserId)) return;
      const targetId = data.userId || data.targetUserId || data.user?._id;
      const nextRole = data.newRole || data.role || data.approvedRole;
      if (!targetId || !nextRole) return;

      if (targetId === currentUser?._id) {
        setCallState(prev => ({ ...prev, role: nextRole }));
      }

      setCallState(prev => {
        const p = new Map(prev.participants);
        const existing = p.get(targetId);
        if (existing) {
          p.set(targetId, { ...existing, role: nextRole });
        } else {
          p.set(targetId, {
            userId: targetId,
            userName: data.userName || 'Participant',
            hasVideo: true,
            hasAudio: true,
            isMuted: false,
            isVideoOff: false,
            role: nextRole
          });
        }
        return { ...prev, participants: p };
      });
    };

    const handleOffer = async (data: any) => {
      // Backend sends: { fromUserId, offer, channelId } for voice channels
      // Call flow sends: { callId, offer, from }
      const from = data.from || data.fromUserId;
      if (!from) return;
      if (!isCallMatch(data?.channelId || data?.callId, from)) return;
      setCallState(prev => {
        const p = new Map(prev.participants);
        if (!p.has(from) && from !== currentUser?._id) {
          p.set(from, {
            userId: from,
            userName: data.userName || 'Participant',
            hasVideo: prev.callType === 'video',
            hasAudio: true,
            isMuted: false,
            isVideoOff: prev.callType !== 'video'
          });
        }
        return { ...prev, status: 'connected', participants: p };
      });
      startDurationTimer();
      await handleIncomingOffer(from, data.offer);
    };

    const handleAnswer = async (data: any) => {
      // Backend sends: { fromUserId, answer, channelId } for voice channels
      // Call flow sends: { callId, answer, from }
      const from = data.from || data.fromUserId;
      if (!from) return;
      if (!isCallMatch(data?.channelId || data?.callId, from)) return;
      setCallState(prev => {
        const p = new Map(prev.participants);
        if (!p.has(from) && from !== currentUser?._id) {
          p.set(from, {
            userId: from,
            userName: data.userName || 'Participant',
            hasVideo: prev.callType === 'video',
            hasAudio: true,
            isMuted: false,
            isVideoOff: prev.callType !== 'video'
          });
        }
        if (prev.status !== 'connected') {
          startDurationTimer();
          return { ...prev, status: 'connected', participants: p };
        }
        return { ...prev, participants: p };
      });
      const pc = peerConnections.current.get(from);
      if (pc && RTCSessionDescription) {
        await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
        // Drain any queued ICE candidates now that remoteDescription is set
        const queued = iceCandidateQueue.current.get(from) || [];
        iceCandidateQueue.current.set(from, []);
        for (const c of queued) {
          try { if (RTCIceCandidate) await pc.addIceCandidate(new RTCIceCandidate(c)); } catch {}
        }
      }
    };

    const handleIceCandidate = async (data: any) => {
      // Backend sends: { fromUserId, candidate, channelId } for voice channels
      // Call flow sends: { callId, candidate, from }
      const from = data.from || data.fromUserId;
      if (!from) return;
      if (!isCallMatch(data?.channelId || data?.callId, from)) return;
      const pc = peerConnections.current.get(from);
      if (!RTCIceCandidate) return;
      if (pc && pc.remoteDescription) {
        try { await pc.addIceCandidate(new RTCIceCandidate(data.candidate)); } catch {}
        // Drain queue
        const queued = iceCandidateQueue.current.get(from) || [];
        iceCandidateQueue.current.set(from, []);
        for (const c of queued) {
          try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch {}
        }
      } else {
        // Queue candidate until remoteDescription is available
        const queue = iceCandidateQueue.current.get(from) || [];
        queue.push(data.candidate);
        iceCandidateQueue.current.set(from, queue);
      }
    };

    const handleCallEnded = (data: { callId?: string; channelId?: string; duration?: number; reason?: string }) => {
      // For voice channels, backend sends channelId; for 1:1 calls, it sends callId
      const eventCallId = isVoiceChannel ? data?.channelId : data?.callId;
      if (!isCallMatch(eventCallId)) return;
      cleanup();
      if (data?.reason === 'declined') {
        setCallState(prev => ({ ...prev, status: 'ended', error: 'Call declined' }));
      } else {
        setCallState(prev => ({ ...prev, status: 'ended', duration: data?.duration || 0 }));
      }
    };

    const handleCallCancelled = (data: { callId?: string; message?: string }) => {
      if (isVoiceChannel || !isCallMatch(data?.callId)) return;
      cleanup();
      setCallState(prev => ({ ...prev, status: 'ended', error: data?.message || 'Call cancelled' }));
    };

    const handleCallInitiated = (data: { callId?: string; status?: string; message?: string }) => {
      if (data?.status === 'busy' || data?.status === 'offline') {
        setCallState(prev => ({
          ...prev,
          status: 'failed',
          error: data.message || (data.status === 'offline' ? 'User is offline' : 'User is busy'),
        }));
        return;
      }
      if (!data?.callId) return;
      setCallState(prev => {
        if (callIdRef.current && callIdRef.current !== data.callId && prev.status !== 'connecting') {
          return prev;
        }
        callIdRef.current = data.callId!;
        return {
          ...prev,
          callId: data.callId!,
          status: data.status === 'ringing' ? 'ringing' : prev.status,
        };
      });
    };

    const handleJoined = (data: any) => {
      if (isVoiceChannel) {
        if (!isCallMatch(data?.channelId || data?.callId)) return;
        setCallState(prev => {
          const p = new Map(prev.participants);
          const rawParticipants = data?.participants || [];
          const connectedUsers = data?.connectedUsers || [];

          [...rawParticipants, ...connectedUsers].forEach((item: any) => {
            const uid = item.userId || item.user?._id || item.user?.id || (typeof item.user === 'string' ? item.user : null) || item._id;
            const uName = item.userName || item.user?.name || item.user?.displayName || item.user?.handle || 'Participant';
            const uAvatar = item.avatar || item.avatarUrl || item.user?.avatar || item.user?.avatarUrl;
            const uRole = item.role || 'speaker';

            if (uid && uid !== currentUser?._id && uid !== 'me') {
              if (!p.has(uid)) {
                p.set(uid, {
                  userId: uid,
                  userName: uName,
                  avatar: uAvatar,
                  hasVideo: true,
                  hasAudio: true,
                  isMuted: false,
                  isVideoOff: false,
                  role: uRole
                });
              } else {
                const existing = p.get(uid)!;
                p.set(uid, { ...existing, userName: uName, avatar: uAvatar || existing.avatar, role: uRole });
              }
            }
          });

          return { ...prev, status: 'connected', participants: p };
        });
        startDurationTimer();
      }
    };

    const handleCallAccepted = async (data: { callId?: string; recipientId?: string; from?: string; acceptedBy?: string }) => {
      if (!isVoiceChannel) {
        // Validate callId match before modifying state or creating WebRTC offer
        if (!isCallMatch(data?.callId)) return;
        
        const acceptedById = data?.acceptedBy || data?.from || recipientIdRef.current;
        const myId = currentUser?._id;
        // Only the caller (whose currentUser._id is NOT acceptedById) creates the WebRTC offer.
        // If myId === acceptedById, I am the accepter — I transition to 'connected' status and wait for caller's offer.
        const isCaller = acceptedById && myId && acceptedById !== myId;
        const targetUser = isCaller ? acceptedById : (myId && recipientIdRef.current !== myId ? recipientIdRef.current : null);

        setCallState(prev => {
          const p = new Map(prev.participants);
          const peerId = targetUser || acceptedById;
          if (peerId && !p.has(peerId) && peerId !== myId) {
            p.set(peerId, {
              userId: peerId,
              userName: 'Participant',
              hasVideo: prev.callType === 'video',
              hasAudio: true,
              isMuted: false,
              isVideoOff: prev.callType !== 'video'
            });
          }
          return { ...prev, status: 'connected', participants: p };
        });
        startDurationTimer();

        if (isCaller && targetUser && RTCPeerConnection) {
          try {
            const pc = getOrCreatePC(targetUser);
            if (pc) {
              attachLocalTracks(pc, localStreamRef.current);
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              const currentSocket = socketClient.getSocket();
              if (currentSocket && callIdRef.current) {
                currentSocket.emit('call:offer', { callId: callIdRef.current, offer, to: targetUser });
              }
            }
          } catch (err) {
            console.warn('[CallManager] Error creating WebRTC offer on call accept:', err);
          }
        }
      }
    };

    const handleCallRejected = (data: { callId?: string; reason?: string }) => {
      if (!isVoiceChannel) {
        if (!isCallMatch(data?.callId)) return;
        cleanup();
        setCallState(prev => ({ ...prev, status: 'ended', error: data?.reason || 'Call declined' }));
      }
    };

    const handleVideoToggled = (data: { userId: string; enabled: boolean; channelId?: string; callId?: string }) => {
      if (!isCallMatch(data?.channelId || data?.callId, data?.userId)) return;
      setCallState(prev => {
        const p = new Map(prev.participants);
        const part = p.get(data.userId);
        if (part) p.set(data.userId, { ...part, hasVideo: data.enabled, isVideoOff: !data.enabled });
        return { ...prev, participants: p };
      });
    };

    const handleAudioToggled = (data: any) => {
      const uid = data.userId || data.targetUserId;
      const isMuted = data.isMuted !== undefined ? data.isMuted : !data.enabled;
      if (!uid || !isCallMatch(data?.channelId || data?.callId, uid)) return;

      if (uid === currentUser?._id) {
        setCallState(prev => ({ ...prev, isMuted }));
      }

      setCallState(prev => {
        const p = new Map(prev.participants);
        const part = p.get(uid);
        if (part) p.set(uid, { ...part, hasAudio: !isMuted, isMuted });
        return { ...prev, participants: p };
      });
    };

    // Applies the computed distance-based gain to the actual remote WebRTC audio
    // track (react-native-webrtc's nonstandard MediaStreamTrack._setVolume), so
    // spatial position genuinely changes what you hear instead of only the UI label.
    const applyDistanceVolume = (stream: any, vol: number) => {
      if (!stream || typeof stream.getAudioTracks !== 'function') return;
      if (roomMode !== 'SPATIAL') {
        vol = 1;
      }
      try {
        stream.getAudioTracks().forEach((track: any) => {
          if (typeof track._setVolume === 'function') track._setVolume(vol);
          track.enabled = true;
        });
      } catch (e) {
        console.warn('[CallManager] Failed to apply distance-based volume:', e);
      }
    };

    const handleMoveMade = (data: { userId: string; x: number; y: number; channelId?: string; callId?: string }) => {
      if (!callIdRef.current) return;
      if (!isCallMatch(data?.channelId || data?.callId)) return;
      setCallState(prev => {
        const MAX_DISTANCE = 450; // Match SpatialRoomView canvas max distance
        if (data.userId === currentUser?._id) {
          const newLocalPos = { x: data.x, y: data.y };
          const p = new Map(prev.participants);
          p.forEach((part, id) => {
            if (part.position) {
              const dist = Math.sqrt(Math.pow(part.position.x - newLocalPos.x, 2) + Math.pow(part.position.y - newLocalPos.y, 2));
              const vol = Math.max(0, 1 - dist / MAX_DISTANCE);
              // Only mute if truly at max range (>= MAX_DISTANCE), not at 200px
              applyDistanceVolume(part.stream, vol);
              p.set(id, { ...part, volume: vol, isMuted: dist >= MAX_DISTANCE });
            }
          });
          return { ...prev, localPosition: newLocalPos, participants: p };
        } else {
          const p = new Map(prev.participants);
          const part = p.get(data.userId);
          if (!part) return prev;
          
          const newPos = { x: data.x, y: data.y };
          const localPos = prev.localPosition || { x: 0, y: 0 };
          const dist = Math.sqrt(Math.pow(newPos.x - localPos.x, 2) + Math.pow(newPos.y - localPos.y, 2));
          const vol = Math.max(0, 1 - dist / MAX_DISTANCE);
          
          // Only mute if truly at max range (>= MAX_DISTANCE), not at 200px
          applyDistanceVolume(part.stream, vol);
          p.set(data.userId, { ...part, position: newPos, volume: vol, isMuted: dist >= MAX_DISTANCE });
          return { ...prev, participants: p };
        }
      });
    };

    const attachCallListeners = (targetSocket: any) => {
      if (isVoiceChannel) {
        bindOn(targetSocket, 'spatial:move-made', handleMoveMade);
      }
      bindOn(targetSocket, isVoiceChannel ? 'voice:user-joined' : 'call:user-joined', handleUserJoined);
      bindOn(targetSocket, 'voice-channel:user-joined', handleUserJoined);
      bindOn(targetSocket, isVoiceChannel ? 'voice:user-left' : 'call:user-left', handleUserLeft);
      bindOn(targetSocket, 'voice-channel:user-left', handleUserLeft);
      bindOn(targetSocket, 'voice:role-updated', handleRoleUpdated);
      bindOn(targetSocket, 'voice:access-granted', handleRoleUpdated);
      bindOn(targetSocket, 'voice:participant-promoted', handleRoleUpdated);
      bindOn(targetSocket, 'voice:participant-demoted', handleRoleUpdated);
      bindOn(targetSocket, 'voice:user-role-changed', handleRoleUpdated);
      bindOn(targetSocket, isVoiceChannel ? 'voice:offer' : 'call:offer', handleOffer);
      bindOn(targetSocket, isVoiceChannel ? 'voice:answer' : 'call:answer', handleAnswer);
      bindOn(targetSocket, isVoiceChannel ? 'voice:ice-candidate' : 'call:ice-candidate', handleIceCandidate);
      bindOn(targetSocket, isVoiceChannel ? 'channel:ended' : 'call:ended', handleCallEnded);
      bindOn(targetSocket, isVoiceChannel ? 'voice:joined' : 'call:joined', handleJoined);
      bindOn(targetSocket, 'call:accepted', handleCallAccepted);
      bindOn(targetSocket, 'call:rejected', handleCallRejected);
      bindOn(targetSocket, 'call:initiated', handleCallInitiated);
      if (!isVoiceChannel) {
        bindOn(targetSocket, 'call:cancelled', handleCallCancelled);
      }
      bindOn(targetSocket, isVoiceChannel ? 'voice:video-status' : 'call:video-toggled', handleVideoToggled);
      bindOn(targetSocket, isVoiceChannel ? 'voice:user-muted' : 'call:audio-toggled', handleAudioToggled);
      bindOn(targetSocket, 'voice:participant-muted', handleAudioToggled);
    };

    const unbindFromActiveSocket = () => {
      if (!activeSocket) return;
      activeSocket.off('connect', handleReconnect);
      boundListeners.forEach(({ event, handler }) => {
        activeSocket.off(event, handler);
      });
      boundListeners.clear();
      activeSocket = null;
    };

    const handleReconnect = () => {
      if (!activeSocket) return;
      console.log('[CallManager] Socket reconnected — re-binding call listeners');
      boundListeners.forEach(({ event, handler }) => {
        activeSocket.off(event, handler);
      });
      boundListeners.clear();
      attachCallListeners(activeSocket);
    };

    const bindToSocket = (nextSocket: any) => {
      if (activeSocket === nextSocket) return;
      unbindFromActiveSocket();
      if (!nextSocket) return;
      activeSocket = nextSocket;
      attachCallListeners(activeSocket);
      activeSocket.on('connect', handleReconnect);
    };

    bindToSocket(socketClient.getSocket());
    const unsubscribeSocketChange = socketClient.onSocketChange((nextSocket) => {
      bindToSocket(nextSocket);
    });

    return () => {
      unsubscribeSocketChange();
      unbindFromActiveSocket();
    };
  }, [callState.callId, currentUser?._id, isVoiceChannel, roomMode]);

  // ─── WebRTC helpers ──────────────────────────────────────────────────────
  const attachLocalTracks = useCallback((pc: any, stream: any) => {
    if (!pc || !stream) return;
    try {
      const senders = typeof pc.getSenders === 'function' ? pc.getSenders() : [];
      stream.getTracks().forEach((track: any) => {
        const alreadyAdded = senders.some((s: any) => s.track && s.track.id === track.id);
        if (!alreadyAdded) {
          if (typeof pc.addTrack === 'function') {
            pc.addTrack(track, stream);
          } else if (typeof pc.addStream === 'function') {
            pc.addStream(stream);
          }
        }
      });
    } catch (e) {
      console.warn('[CallManager] attachLocalTracks error:', e);
    }
  }, []);

  const getOrCreatePC = useCallback((participantId: string): any => {
    if (!RTCPeerConnection) return null;
    let pc = peerConnections.current.get(participantId);
    if (!pc) {
      pc = new RTCPeerConnection(iceServersRef.current || ICE_SERVERS);
      pc.onicecandidate = (event: any) => {
        if (event.candidate && callIdRef.current) {
          // Get fresh socket for emit (may have reconnected)
          const currentSocket = socketClient.getSocket();
          if (currentSocket) {
            if (isVoiceChannel) {
              currentSocket.emit('voice:ice-candidate', {
                channelId: callIdRef.current,
                candidate: event.candidate.toJSON(),
                targetUserId: participantId,
              });
            } else {
              currentSocket.emit('call:ice-candidate', {
                callId: callIdRef.current,
                candidate: event.candidate.toJSON(),
                to: participantId,
              });
            }
          }
        }
      };

      pc.oniceconnectionstatechange = () => {
        console.log(`[WebRTC] ICE state with ${participantId}: ${pc.iceConnectionState}`);
        if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
          setCallState(prev => (prev.status === 'connected' ? prev : { ...prev, status: 'connected' }));
          startDurationTimer();
        } else if (pc.iceConnectionState === 'failed') {
          if (!iceRestartAttemptedRef.current.has(participantId)) {
            iceRestartAttemptedRef.current.add(participantId);
            console.warn(`[WebRTC] ICE failed with ${participantId} — attempting automatic ICE restart`);
            try {
              pc.restartIce?.();
              if (pc.localDescription?.type === 'offer') {
                (async () => {
                  try {
                    const offer = await pc.createOffer({ iceRestart: true });
                    await pc.setLocalDescription(offer);
                    const currentSocket = socketClient.getSocket();
                    const targetCallId = callIdRef.current;
                    if (currentSocket && targetCallId) {
                      if (isVoiceChannel) {
                        currentSocket.emit('voice:offer', { channelId: targetCallId, offer, targetUserId: participantId });
                      } else {
                        currentSocket.emit('call:offer', { callId: targetCallId, offer, to: participantId });
                      }
                    }
                  } catch (restartErr) {
                    console.warn('[WebRTC] ICE restart re-offer failed:', restartErr);
                  }
                })();
              }
            } catch (e) {
              console.warn('[WebRTC] restartIce error:', e);
            }
          } else {
            console.warn(`[WebRTC] ICE failed with ${participantId} after restart — giving up`);
            setCallState(prev => (prev.status === 'ended' ? prev : { ...prev, status: 'failed', error: 'Connection failed' }));
          }
        }
      };

      pc.onconnectionstatechange = () => {
        console.log(`[WebRTC] Connection state with ${participantId}: ${pc.connectionState}`);
        if (pc.connectionState === 'connected') {
          setCallState(prev => (prev.status === 'connected' ? prev : { ...prev, status: 'connected' }));
          startDurationTimer();
        }
      };
      pc.ontrack = (event: any) => {
        const incomingStream = (event.streams && event.streams[0]) ? event.streams[0] : null;
        const incomingTrack = event.track;

        // Explicitly enable the track so audio plays
        if (incomingTrack) {
          incomingTrack.enabled = true;
          console.log(`[WebRTC] Received ${incomingTrack.kind} track from ${participantId}, enabled=${incomingTrack.enabled}`);
        }

        setCallState(prev => {
          const p = new Map(prev.participants);
          const existing = p.get(participantId);
          let stream = existing?.stream || incomingStream;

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

          const finalStream = stream || incomingStream;

          // Apply distance-based gain only in spatial mode; full volume in standard rooms
          if (incomingTrack?.kind === 'audio' && typeof finalStream?.getAudioTracks === 'function') {
            const isSpatial = roomMode === 'SPATIAL';
            const MAX_DISTANCE = 450;
            const localPos = prev.localPosition || { x: 0, y: 0 };
            const pos = existing?.position;
            const vol = (isSpatial && pos)
              ? Math.max(0.1, 1 - Math.sqrt(Math.pow(pos.x - localPos.x, 2) + Math.pow(pos.y - localPos.y, 2)) / MAX_DISTANCE)
              : 1;
            try {
              finalStream.getAudioTracks().forEach((track: any) => {
                if (typeof track._setVolume === 'function') track._setVolume(vol);
                track.enabled = true;
              });
            } catch (e) {}
          }

          const updated = {
            ...(existing || { userId: participantId, userName: 'Participant', isMuted: false, isVideoOff: false }),
            stream: finalStream,
            hasVideo: Boolean(
              existing?.hasVideo ||
              incomingTrack?.kind === 'video' ||
              (typeof finalStream?.getVideoTracks === 'function' && finalStream.getVideoTracks().length > 0)
            ),
            hasAudio: Boolean(
              existing?.hasAudio ||
              incomingTrack?.kind === 'audio' ||
              (typeof finalStream?.getAudioTracks === 'function' && finalStream.getAudioTracks().length > 0)
            ),
          };
          p.set(participantId, updated);
          return { ...prev, status: 'connected', participants: p };
        });
        startDurationTimer();
      };

      // Immediately attach local stream tracks if already acquired
      if (localStreamRef.current) {
        try {
          localStreamRef.current.getTracks().forEach((track: any) => {
            if (typeof pc.addTrack === 'function') {
              pc.addTrack(track, localStreamRef.current);
            } else if (typeof pc.addStream === 'function') {
              pc.addStream(localStreamRef.current);
            }
          });
        } catch (e) {
          console.warn('[CallManager] getOrCreatePC: failed to attach local tracks', e);
        }
      }

      peerConnections.current.set(participantId, pc);
    }
    return pc;
  }, [startDurationTimer, isVoiceChannel]);

  const handleIncomingOffer = useCallback(async (from: string, offer: any) => {
    if (!RTCSessionDescription || !RTCPeerConnection) return;
    setCallState(prev => ({ ...prev, status: 'connected' }));
    startDurationTimer();
    const pc = getOrCreatePC(from);
    if (!pc) return;
    // Ensure local tracks attached (getOrCreatePC already does this, but belt-and-suspenders)
    attachLocalTracks(pc, localStreamRef.current);
    await pc.setRemoteDescription(new RTCSessionDescription(offer));
    // Drain queued ICE candidates now that remoteDescription is set
    const queued = iceCandidateQueue.current.get(from) || [];
    iceCandidateQueue.current.set(from, []);
    for (const c of queued) {
      try {
        if (RTCIceCandidate) await pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {}
    }
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    const targetCallId = callIdRef.current || callState.callId;
    // Get fresh socket for emit (may have reconnected)
    const currentSocket = socketClient.getSocket();
    if (currentSocket && targetCallId) {
      if (isVoiceChannel) {
        // Backend expects: { channelId, answer, targetUserId }
        currentSocket.emit('voice:answer', { channelId: targetCallId, answer, targetUserId: from });
      } else {
        currentSocket.emit('call:answer', { callId: targetCallId, answer, to: from });
      }
    }
  }, [getOrCreatePC, callState.callId, attachLocalTracks, startDurationTimer, isVoiceChannel]);

  const getUserMedia = useCallback(async (type: 'audio' | 'video', role: CallRole = 'speaker') => {
    if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') return null;
    if (role === 'listener') return null;
    if (type !== 'video') {
      try {
        return await mediaDevices.getUserMedia({ audio: true, video: false });
      } catch (err) {
        console.warn('[CallManager] getUserMedia audio error:', err);
        return null;
      }
    }

    // For video: try front camera constraint first, then video: { facingMode: 'user' }, then video: true
    try {
      return await mediaDevices.getUserMedia({
        audio: true,
        video: { facingMode: 'user' },
      });
    } catch (err1) {
      try {
        return await mediaDevices.getUserMedia({
          audio: true,
          video: true,
        });
      } catch (err2) {
        console.warn('[CallManager] getUserMedia camera fallback failed:', err2);
        try {
          return await mediaDevices.getUserMedia({ audio: true, video: false });
        } catch {
          return null;
        }
      }
    }
  }, []);

  // ─── Public actions ──────────────────────────────────────────────────────
  const initiateCall = useCallback(async (recipientId: string, type: 'audio' | 'video', chatId?: string) => {
    if (!currentUser) throw new Error('Not authenticated');
    recipientIdRef.current = recipientId;
    setCallState(prev => {
      const p = new Map(prev.participants);
      if (!p.has(recipientId)) {
        p.set(recipientId, {
          userId: recipientId,
          userName: 'Participant',
          hasVideo: type === 'video',
          hasAudio: true,
          isMuted: false,
          isVideoOff: type !== 'video'
        });
      }
      return { ...prev, status: 'connecting', callType: type, error: null, participants: p };
    });
    try {
      if (typeof fetchIceServers === 'function') {
        iceServersRef.current = await fetchIceServers();
      }
      await configureAudioMode(type === 'video', type);
      const localStream = await getUserMedia(type);
      if (localStream) {
        localStreamRef.current = localStream;
        setCallState(prev => ({ ...prev, localStream }));
      }

      const res = await axiosClient.post(ENDPOINTS.CALLS.INITIATE, { recipientId, callType: type, chatId });
      const newCallId = res.data.data?._id || res.data.data?.id || res.data.data?.callId || res.data?._id || res.data?.id || res.data?.callId;
      if (!newCallId) throw new Error('No call ID returned');

      callIdRef.current = newCallId;
      setCallState(prev => ({ ...prev, callId: newCallId, status: 'connecting' }));
      const currentSocket = socketClient.getSocket();
      if (currentSocket) {
        currentSocket.emit('call:initiate', { recipientId, callType: type, chatId, callId: newCallId });
      }
    } catch (error: any) {
      setCallState(prev => ({ ...prev, status: 'failed', error: error.message }));
      throw error;
    }
  }, [currentUser, getUserMedia]);

  const joinCall = useCallback(async (joinCallId: string, role?: CallRole) => {
    if (!currentUser) throw new Error('Not authenticated');
    const actualRole = role || callState.role;
    callIdRef.current = joinCallId;
    setCallState(prev => ({ ...prev, callId: joinCallId, status: 'connecting', error: null, role: actualRole }));
    try {
      if (typeof fetchIceServers === 'function') {
        iceServersRef.current = await fetchIceServers();
      }
      await configureAudioMode(callState.callType === 'video', callState.callType);
      if (!isVoiceChannel) { await axiosClient.post(ENDPOINTS.CALLS.JOIN(joinCallId)); }
      try {
        const localStream = await getUserMedia(callState.callType, actualRole);
        if (localStream) {
          localStreamRef.current = localStream;
          setCallState(prev => ({ ...prev, localStream }));
        }
      } catch (mediaErr) {
        console.warn('[CallManager] Audio stream capture warning on dev/emulator:', mediaErr);
      }

      const currentSocket = socketClient.getSocket();
      if (currentSocket) {
        if (isVoiceChannel) {
          currentSocket.emit('voice-channel:join-room', joinCallId);
          currentSocket.emit('voice:join', { channelId: joinCallId });
          setCallState(prev => ({ ...prev, status: 'connected', error: null }));
          startDurationTimer();
        } else {
          currentSocket.emit('call:accept', { callId: joinCallId });
          setCallState(prev => ({ ...prev, status: 'connecting' }));
        }
      }
    } catch (error: any) {
      if (callIdRef.current) {
        const currentSocket = socketClient.getSocket();
        if (currentSocket) {
          currentSocket.emit('call:reject', { callId: callIdRef.current, reason: 'failed' });
        }
      }
      setCallState(prev => ({ ...prev, status: 'failed', error: error.message }));
      throw error;
    }
  }, [currentUser, getUserMedia, callState.callType, isVoiceChannel]);

  const leaveCall = useCallback(async () => {
    const currentCallId = callIdRef.current || callState.callId;
    cleanup();
    if (currentCallId) {
      const currentSocket = socketClient.getSocket();
      if (currentSocket) {
        if (isVoiceChannel) {
          currentSocket.emit('voice:leave', { roomId: currentCallId, channelId: currentCallId });
          currentSocket.emit('voice-channel:leave-room', currentCallId);
          axiosClient.post(ENDPOINTS.VOICE.LEAVE(currentCallId)).catch(() => {});
        } else {
          currentSocket.emit('call:leave', { callId: currentCallId });
        }
      }
    }
    setCallState(prev => ({ ...prev, status: 'ended', callId: null }));
  }, [callState.callId, cleanup, isVoiceChannel]);

  const toggleMute = useCallback(() => {
    const { localStream, callId: currentCallId } = callState;
    if (!localStream) return;
    try {
      const track = localStream.getAudioTracks()[0];
      if (track) {
        track.enabled = !track.enabled;
        const muted = !track.enabled;
        setCallState(prev => ({ ...prev, isMuted: muted }));
        const currentSocket = socketClient.getSocket();
        if (currentSocket) {
          if (isVoiceChannel) {
            currentSocket.emit('voice:mute-status', { channelId: currentCallId, isMuted: muted });
          } else {
            currentSocket.emit('call:toggle-audio', { callId: currentCallId, enabled: track.enabled });
          }
        }
      }
    } catch {}
  }, [callState.localStream, callState.callId, isVoiceChannel]);

  const toggleVideo = useCallback(async () => {
    const { localStream, callId: currentCallId } = callState;
    if (!localStream) return;
    try {
      let track = typeof localStream.getVideoTracks === 'function' ? localStream.getVideoTracks()[0] : null;
      let addedNewTrack = false;
      if (!track) {
        // Voice call upgrading camera ON: acquire video track, attach to stream & renegotiate peer connections
        const videoStream = await getUserMedia('video');
        videoStream?.getAudioTracks?.().forEach((t: any) => t.stop?.());
        const newTrack = videoStream?.getVideoTracks?.()[0];
        if (newTrack) {
          newTrack.enabled = true;
          localStream.addTrack?.(newTrack);
          addedNewTrack = true;
          track = newTrack;
          const currentSocket = socketClient.getSocket();
          for (const [participantId, pc] of peerConnections.current.entries()) {
            try {
              pc.addTrack?.(newTrack, localStream);
              if (currentSocket && currentCallId) {
                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);
                if (isVoiceChannel) {
                  currentSocket.emit('voice:offer', { channelId: currentCallId, offer, targetUserId: participantId });
                } else {
                  currentSocket.emit('call:offer', { callId: currentCallId, offer, to: participantId });
                }
              }
            } catch (err) {
              console.warn('[CallManager] Video upgrade renegotiation error:', err);
            }
          }
        }
      } else {
        track.enabled = !track.enabled;
      }
      if (track) {
        const videoOff = addedNewTrack ? false : !track.enabled;
        setCallState(prev => ({ ...prev, isVideoOff: videoOff, localStream }));
        const currentSocket = socketClient.getSocket();
        if (currentSocket) {
          if (isVoiceChannel) {
            currentSocket.emit('voice:video-status', { channelId: currentCallId, isVideoEnabled: !videoOff });
          } else {
            currentSocket.emit('call:toggle-video', { callId: currentCallId, enabled: track.enabled });
          }
        }
      }
    } catch {}
  }, [callState.localStream, callState.callId, isVoiceChannel, getUserMedia]);

  const toggleSpeaker = useCallback(() => {
    setCallState(prev => {
      const nextSpeaker = !prev.isSpeakerOn;
      configureAudioMode(nextSpeaker, prev.callType);
      return { ...prev, isSpeakerOn: nextSpeaker };
    });
  }, []);

  const switchCamera = useCallback(async () => {
    const { localStream } = callState;
    if (!localStream || !mediaDevices) return;
    try {
      const tracks = localStream.getVideoTracks();
      if (tracks[0] && typeof tracks[0]._switchCamera === 'function') {
        tracks[0]._switchCamera(); // react-native-webrtc specific
      }
    } catch (e) {
      console.warn('[CallManager] switchCamera error:', e);
    }
  }, [callState.localStream]);

  const clearError = useCallback(() => {
    setCallState(prev => ({ ...prev, error: null }));
  }, []);

  const moveTo = useCallback((x: number, y: number) => {
    const targetRoomId = callIdRef.current || callState.callId;
    if (!targetRoomId) return;
    const currentSocket = socketClient.getSocket();
    if (!currentSocket) return;
    currentSocket.emit('spatial:move', { roomId: targetRoomId, x, y });
  }, [callState.callId]);

  const changeRole = useCallback(async (newRole: CallRole) => {
    const prevRole = callState.role;
    if (prevRole === newRole) return;

    setCallState(prev => ({ ...prev, role: newRole }));

    if (newRole === 'listener' && prevRole !== 'listener') {
      if (callState.localStream) {
        try { callState.localStream.getTracks().forEach((t: any) => t.stop()); } catch {}
        setCallState(prev => ({ ...prev, localStream: null, isMuted: true, isVideoOff: true }));
        const currentSocket = socketClient.getSocket();
        if (currentSocket) {
          if (isVoiceChannel) {
            currentSocket.emit('voice:mute-status', {
              channelId: callIdRef.current || callState.callId,
              isMuted: true,
            });
          } else {
            currentSocket.emit('call:toggle-audio', { callId: callState.callId, enabled: false });
          }
          if (callState.callType === 'video') {
            currentSocket.emit('call:toggle-video', { callId: callState.callId, enabled: false });
          }
        }
      }
    } else if (newRole !== 'listener' && prevRole === 'listener') {
      if (!callState.localStream) {
        const stream = await getUserMedia(callState.callType, newRole);
        if (stream) {
          setCallState(prev => ({ ...prev, localStream: stream, isMuted: false, isVideoOff: false }));
          peerConnections.current.forEach(async (pc, participantId) => {
            if (stream && typeof pc.addStream === 'function') {
              try { pc.addStream(stream); } catch(e) {}
            } else if (stream && typeof pc.addTrack === 'function') {
              stream.getTracks().forEach((track: any) => {
                try { pc.addTrack(track, stream); } catch(e) {}
              });
            }
            try {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              const currentSocket = socketClient.getSocket();
              if (currentSocket && callState.callId) {
                if (isVoiceChannel) {
                  currentSocket.emit('voice:offer', {
                    channelId: callState.callId,
                    offer,
                    targetUserId: participantId
                  });
                } else {
                  currentSocket.emit('call:offer', {
                    callId: callState.callId,
                    offer,
                    to: participantId
                  });
                }
              }
            } catch(e) {}
          });
          const currentSocket = socketClient.getSocket();
          if (currentSocket) {
            if (isVoiceChannel) {
              currentSocket.emit('voice:mute-status', {
                channelId: callIdRef.current || callState.callId,
                isMuted: false,
              });
            } else {
              currentSocket.emit('call:toggle-audio', {
                callId: callIdRef.current || callState.callId,
                enabled: true,
              });
            }
            if (callState.callType === 'video') {
              currentSocket.emit('call:toggle-video', { callId: callState.callId, enabled: true });
            }
          }
        }
      }
    }
  }, [callState.role, callState.localStream, callState.callType, callState.callId, getUserMedia, isVoiceChannel]);

  const updateParticipantRole = useCallback((targetUserId: string, newRole: CallRole) => {
    if (targetUserId === currentUser?._id) {
      changeRole(newRole);
    }
    setCallState(prev => {
      const p = new Map(prev.participants);
      const existing = p.get(targetUserId);
      if (existing) {
        p.set(targetUserId, { ...existing, role: newRole });
      }
      return { ...prev, participants: p };
    });
  }, [currentUser?._id, changeRole]);

  const updateParticipantMute = useCallback((targetUserId: string, isMuted: boolean) => {
    if (targetUserId === currentUser?._id) {
      setCallState(prev => ({ ...prev, isMuted }));
    }
    setCallState(prev => {
      const p = new Map(prev.participants);
      const existing = p.get(targetUserId);
      if (existing) {
        p.set(targetUserId, { ...existing, isMuted, hasAudio: !isMuted });
      }
      return { ...prev, participants: p };
    });
  }, [currentUser?._id]);

  const kickParticipant = useCallback((targetUserId: string) => {
    setCallState(prev => {
      const p = new Map(prev.participants);
      p.delete(targetUserId);
      return { ...prev, participants: p };
    });
    const pc = peerConnections.current.get(targetUserId);
    if (pc) { try { pc.close(); } catch {} peerConnections.current.delete(targetUserId); }
  }, []);

  return {
    state: {
      callId: callState.callId,
      callType: callState.callType,
      status: callState.status,
      localStream: callState.localStream,
      participants: callState.participants,
      error: callState.error,
    },
    // Convenience aliases
    callStatus: callState.status,
    callDuration: callState.duration,
    formatDuration,
    isMuted: callState.isMuted,
    isVideoOff: callState.isVideoOff,
    isSpeakerOn: callState.isSpeakerOn,
    // Actions
    initiateCall,
    joinCall,
    leaveCall,
    endCall: leaveCall,
    toggleMute,
    toggleVideo,
    toggleSpeaker,
    switchCamera,
    clearError,
    changeRole,
    updateParticipantRole,
    updateParticipantMute,
    kickParticipant,
    role: callState.role,
    moveTo,
  };
};
