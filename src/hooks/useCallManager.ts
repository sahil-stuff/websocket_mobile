import { useState, useCallback, useRef, useEffect } from 'react';
import { socketClient } from '../core/socket/socketClient';
import { ENDPOINTS } from '../core/api/endpoints';
import { axiosClient } from '../core/api/axiosClient';
import { useSelector } from 'react-redux';
import { RootState } from '../store';

// ─── react-native-webrtc types (safe optional import) ───────────────────────
let mediaDevices: any = null;
let RTCPeerConnection: any = null;
let RTCSessionDescription: any = null;
let RTCIceCandidate: any = null;

try {
  const webrtc = require('react-native-webrtc');
  mediaDevices = webrtc.mediaDevices;
  RTCPeerConnection = webrtc.RTCPeerConnection;
  RTCSessionDescription = webrtc.RTCSessionDescription;
  RTCIceCandidate = webrtc.RTCIceCandidate;
} catch (e) {
  console.warn('[CallManager] react-native-webrtc not available');
}

export type CallRole = 'host' | 'co-host' | 'speaker' | 'listener';

export interface CallParticipant {
  userId: string;
  userName: string;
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
  joinCall: (callId: string) => Promise<void>;
  leaveCall: () => Promise<void>;
  endCall: () => Promise<void>;
  toggleMute: () => void;
  toggleVideo: () => void;
  toggleSpeaker: () => void;
  switchCamera: () => void;
  clearError: () => void;
  changeRole: (newRole: CallRole) => Promise<void>;
  role: CallRole;
  moveTo?: (x: number, y: number) => void;
}

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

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
    isVideoOff: false,
    isSpeakerOn: false,
    role: initialRole,
    localPosition: { x: 0, y: 0 },
  });

  const peerConnections = useRef<Map<string, any>>(new Map());
  const durationInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const socket = socketClient.getSocket();

  // ─── Duration timer ──────────────────────────────────────────────────────
  const startDurationTimer = useCallback(() => {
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
    if (durationInterval.current) {
      clearInterval(durationInterval.current);
      durationInterval.current = null;
    }
    setCallState(prev => {
      if (prev.localStream) {
        try { prev.localStream.getTracks().forEach((t: any) => t.stop()); } catch {}
      }
      return prev;
    });
    peerConnections.current.forEach(pc => { try { pc.close(); } catch {} });
    peerConnections.current.clear();
  }, []);

  // ─── Socket events ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!socket) return;

    const handleUserJoined = (data: { userId: string; userName: string }) => {
      if (data.userId === currentUser?._id) return;
      setCallState(prev => {
        const p = new Map(prev.participants);
        p.set(data.userId, { userId: data.userId, userName: data.userName, hasVideo: true, hasAudio: true, isMuted: false, isVideoOff: false });
        return { ...prev, participants: p };
      });
    };

    const handleUserLeft = (data: { userId: string }) => {
      setCallState(prev => {
        const p = new Map(prev.participants);
        p.delete(data.userId);
        return { ...prev, participants: p };
      });
      const pc = peerConnections.current.get(data.userId);
      if (pc) { try { pc.close(); } catch {} peerConnections.current.delete(data.userId); }
    };

    const handleOffer = async (data: { callId: string; offer: any; from: string }) => {
      if (data.callId !== callState.callId) return;
      await handleIncomingOffer(data.from, data.offer);
    };

    const handleAnswer = async (data: { callId: string; answer: any; from: string }) => {
      if (data.callId !== callState.callId) return;
      const pc = peerConnections.current.get(data.from);
      if (pc && RTCSessionDescription) {
        await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
      }
    };

    const handleIceCandidate = async (data: { callId: string; candidate: any; from: string }) => {
      if (data.callId !== callState.callId) return;
      const pc = peerConnections.current.get(data.from);
      if (pc && pc.remoteDescription && RTCIceCandidate) {
        try { await pc.addIceCandidate(new RTCIceCandidate(data.candidate)); } catch {}
      }
    };

    const handleCallEnded = (data: { callId: string; duration: number }) => {
      if (data.callId !== callState.callId) return;
      cleanup();
      setCallState(prev => ({ ...prev, status: 'ended', duration: data.duration }));
    };

    const handleJoined = (data: { callId: string }) => {
      if (isVoiceChannel && data.callId === callState.callId) {
        setCallState(prev => ({ ...prev, status: 'connected' }));
        startDurationTimer();
      }
    };

    const handleCallAccepted = (data: { callId?: string }) => {
      if (!isVoiceChannel) {
        setCallState(prev => ({ ...prev, status: 'connected' }));
        startDurationTimer();
      }
    };

    const handleCallRejected = (data: { callId?: string; reason?: string }) => {
      if (!isVoiceChannel) {
        cleanup();
        setCallState(prev => ({ ...prev, status: 'ended', error: data?.reason || 'Call declined' }));
      }
    };

    const handleVideoToggled = (data: { userId: string; enabled: boolean }) => {
      setCallState(prev => {
        const p = new Map(prev.participants);
        const part = p.get(data.userId);
        if (part) p.set(data.userId, { ...part, hasVideo: data.enabled, isVideoOff: !data.enabled });
        return { ...prev, participants: p };
      });
    };

    const handleAudioToggled = (data: { userId: string; enabled: boolean }) => {
      setCallState(prev => {
        const p = new Map(prev.participants);
        const part = p.get(data.userId);
        if (part) p.set(data.userId, { ...part, hasAudio: data.enabled, isMuted: !data.enabled });
        return { ...prev, participants: p };
      });
    };

    const handleMoveMade = (data: { userId: string; x: number; y: number }) => {
      setCallState(prev => {
        const MAX_DISTANCE = 300;
        if (data.userId === currentUser?._id) {
          const newLocalPos = { x: data.x, y: data.y };
          const p = new Map(prev.participants);
          p.forEach((part, id) => {
            if (part.position) {
              const dist = Math.sqrt(Math.pow(part.position.x - newLocalPos.x, 2) + Math.pow(part.position.y - newLocalPos.y, 2));
              const vol = Math.max(0, 1 - dist / MAX_DISTANCE);
              p.set(id, { ...part, volume: vol, isMuted: dist > 200 });
            }
          });
          return { ...prev, localPosition: newLocalPos, participants: p };
        } else {
          const p = new Map(prev.participants);
          const part = p.get(data.userId);
          if (!part) return prev;
          
          const newPos = { x: data.x, y: data.y };
          const dist = Math.sqrt(Math.pow(newPos.x - prev.localPosition.x, 2) + Math.pow(newPos.y - prev.localPosition.y, 2));
          const vol = Math.max(0, 1 - dist / MAX_DISTANCE);
          
          p.set(data.userId, { ...part, position: newPos, volume: vol, isMuted: dist > 200 });
          return { ...prev, participants: p };
        }
      });
    };

    if (isVoiceChannel && roomMode === 'SPATIAL') {
      socket.on('spatial:move-made', handleMoveMade);
    }

    socket.on(isVoiceChannel ? 'voice:user-joined' : 'call:user-joined', handleUserJoined);
    socket.on(isVoiceChannel ? 'voice:user-left' : 'call:user-left', handleUserLeft);
    socket.on(isVoiceChannel ? 'voice:offer' : 'call:offer', handleOffer);
    socket.on(isVoiceChannel ? 'voice:answer' : 'call:answer', handleAnswer);
    socket.on(isVoiceChannel ? 'voice:ice-candidate' : 'call:ice-candidate', handleIceCandidate);
    socket.on(isVoiceChannel ? 'channel:ended' : 'call:ended', handleCallEnded);
    socket.on(isVoiceChannel ? 'voice-channel:user-joined' : 'call:joined', handleJoined);
    socket.on('call:accepted', handleCallAccepted);
    socket.on('call:rejected', handleCallRejected);
    socket.on(isVoiceChannel ? 'voice:video-status' : 'call:video-toggled', handleVideoToggled);
    socket.on(isVoiceChannel ? 'voice:user-muted' : 'call:audio-toggled', handleAudioToggled);

    return () => {
      if (isVoiceChannel && roomMode === 'SPATIAL') {
        socket.off('spatial:move-made', handleMoveMade);
      }
      socket.off(isVoiceChannel ? 'voice:user-joined' : 'call:user-joined', handleUserJoined);
      socket.off(isVoiceChannel ? 'voice:user-left' : 'call:user-left', handleUserLeft);
      socket.off(isVoiceChannel ? 'voice:offer' : 'call:offer', handleOffer);
      socket.off(isVoiceChannel ? 'voice:answer' : 'call:answer', handleAnswer);
      socket.off(isVoiceChannel ? 'voice:ice-candidate' : 'call:ice-candidate', handleIceCandidate);
      socket.off(isVoiceChannel ? 'channel:ended' : 'call:ended', handleCallEnded);
      socket.off(isVoiceChannel ? 'voice-channel:user-joined' : 'call:joined', handleJoined);
      socket.off('call:accepted', handleCallAccepted);
      socket.off('call:rejected', handleCallRejected);
      socket.off(isVoiceChannel ? 'voice:video-status' : 'call:video-toggled', handleVideoToggled);
      socket.off(isVoiceChannel ? 'voice:user-muted' : 'call:audio-toggled', handleAudioToggled);
    };
  }, [socket, callState.callId, currentUser?._id]);

  // ─── WebRTC helpers ──────────────────────────────────────────────────────
  const getOrCreatePC = useCallback((participantId: string): any => {
    if (!RTCPeerConnection) return null;
    let pc = peerConnections.current.get(participantId);
    if (!pc) {
      pc = new RTCPeerConnection(ICE_SERVERS);
      pc.onicecandidate = (event: any) => {
        if (event.candidate && socket && callState.callId) {
          socket.emit(isVoiceChannel ? 'voice:ice-candidate' : 'call:ice-candidate', { callId: callState.callId, candidate: event.candidate.toJSON(), to: participantId });
        }
      };
      pc.ontrack = (event: any) => {
        const [remoteStream] = event.streams;
        setCallState(prev => {
          const p = new Map(prev.participants);
          const part = p.get(participantId);
          if (part) p.set(participantId, { ...part, stream: remoteStream, hasVideo: true, hasAudio: true });
          return { ...prev, participants: p };
        });
      };
      peerConnections.current.set(participantId, pc);
    }
    return pc;
  }, [socket, callState.callId]);

  const handleIncomingOffer = useCallback(async (from: string, offer: any) => {
    if (!RTCSessionDescription || !RTCPeerConnection) return;
    const pc = getOrCreatePC(from);
    if (!pc) return;
    await pc.setRemoteDescription(new RTCSessionDescription(offer));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    if (socket && callState.callId) {
      socket.emit(isVoiceChannel ? 'voice:answer' : 'call:answer', { callId: callState.callId, answer, to: from });
    }
  }, [getOrCreatePC, socket, callState.callId]);

  const getUserMedia = useCallback(async (type: 'audio' | 'video', role: CallRole = 'speaker') => {
    if (!mediaDevices) return null;
    if (role === 'listener') return null;
    return mediaDevices.getUserMedia({
      audio: true,
      video: type === 'video' ? { facingMode: 'user' } : false,
    });
  }, []);

  // ─── Public actions ──────────────────────────────────────────────────────
  const initiateCall = useCallback(async (recipientId: string, type: 'audio' | 'video', chatId?: string) => {
    if (!currentUser) throw new Error('Not authenticated');
    setCallState(prev => ({ ...prev, status: 'connecting', callType: type, error: null }));
    try {
      const localStream = await getUserMedia(type);
      if (localStream) setCallState(prev => ({ ...prev, localStream }));

      const res = await axiosClient.post(ENDPOINTS.CALLS.INITIATE, { recipientId, callType: type, chatId });
      const newCallId = res.data.data?._id || res.data.data?.id || res.data.data?.callId || res.data?._id || res.data?.id || res.data?.callId;
      if (!newCallId) throw new Error('No call ID returned');

      setCallState(prev => ({ ...prev, callId: newCallId, status: 'ringing' }));
      socket?.emit('call:initiate', { recipientId, callType: type, chatId, callId: newCallId });
    } catch (error: any) {
      setCallState(prev => ({ ...prev, status: 'failed', error: error.message }));
      throw error;
    }
  }, [currentUser, getUserMedia, socket]);

  const joinCall = useCallback(async (joinCallId: string, role?: CallRole) => {
    if (!currentUser) throw new Error('Not authenticated');
    const actualRole = role || callState.role;
    setCallState(prev => ({ ...prev, callId: joinCallId, status: 'connecting', error: null, role: actualRole }));
    try {
      if (!isVoiceChannel) { await axiosClient.post(ENDPOINTS.CALLS.JOIN(joinCallId)); }
      const localStream = await getUserMedia(callState.callType, actualRole);
      if (localStream) setCallState(prev => ({ ...prev, localStream }));
      if (isVoiceChannel) {
        socket?.emit('voice-channel:join-room', joinCallId);
        setCallState(prev => ({ ...prev, status: 'connected' }));
        startDurationTimer();
      } else {
        socket?.emit('call:accept', { callId: joinCallId });
        setCallState(prev => ({ ...prev, status: 'connecting' }));
      }
    } catch (error: any) {
      setCallState(prev => ({ ...prev, status: 'failed', error: error.message }));
      throw error;
    }
  }, [currentUser, getUserMedia, socket, callState.callType]);

  const leaveCall = useCallback(async () => {
    const { callId: currentCallId } = callState;
    cleanup();
    if (currentCallId) {
      socket?.emit('call:leave', { callId: currentCallId });
      try { await axiosClient.post(ENDPOINTS.CALLS.END(currentCallId)); } catch {}
    }
    setCallState(prev => ({ ...prev, status: 'ended', callId: null }));
  }, [callState.callId, socket, cleanup]);

  const toggleMute = useCallback(() => {
    const { localStream, callId: currentCallId } = callState;
    if (!localStream) return;
    try {
      const track = localStream.getAudioTracks()[0];
      if (track) {
        track.enabled = !track.enabled;
        const muted = !track.enabled;
        setCallState(prev => ({ ...prev, isMuted: muted }));
        socket?.emit('call:toggle-audio', { callId: currentCallId, enabled: track.enabled });
      }
    } catch {}
  }, [callState.localStream, callState.callId, socket]);

  const toggleVideo = useCallback(() => {
    const { localStream, callId: currentCallId } = callState;
    if (!localStream) return;
    try {
      const track = localStream.getVideoTracks()[0];
      if (track) {
        track.enabled = !track.enabled;
        const videoOff = !track.enabled;
        setCallState(prev => ({ ...prev, isVideoOff: videoOff }));
        socket?.emit('call:toggle-video', { callId: currentCallId, enabled: track.enabled });
      }
    } catch {}
  }, [callState.localStream, callState.callId, socket]);

  const toggleSpeaker = useCallback(() => {
    setCallState(prev => ({ ...prev, isSpeakerOn: !prev.isSpeakerOn }));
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
    if (!socket || !callState.callId) return;
    socket.emit('spatial:move', { callId: callState.callId, x, y });
  }, [socket, callState.callId]);

  const changeRole = useCallback(async (newRole: CallRole) => {
    const prevRole = callState.role;
    if (prevRole === newRole) return;

    setCallState(prev => ({ ...prev, role: newRole }));

    if (newRole === 'listener' && prevRole !== 'listener') {
      if (callState.localStream) {
        try { callState.localStream.getTracks().forEach((t: any) => t.stop()); } catch {}
        setCallState(prev => ({ ...prev, localStream: null, isMuted: true, isVideoOff: true }));
        socket?.emit('call:toggle-audio', { callId: callState.callId, enabled: false });
        if (callState.callType === 'video') {
          socket?.emit('call:toggle-video', { callId: callState.callId, enabled: false });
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
              if (socket && callState.callId) {
                socket.emit(isVoiceChannel ? 'voice:offer' : 'call:offer', {
                  callId: callState.callId,
                  offer,
                  to: participantId
                });
              }
            } catch(e) {}
          });
          socket?.emit('call:toggle-audio', { callId: callState.callId, enabled: true });
          if (callState.callType === 'video') {
            socket?.emit('call:toggle-video', { callId: callState.callId, enabled: true });
          }
        }
      }
    }
  }, [callState.role, callState.localStream, callState.callType, callState.callId, socket, getUserMedia]);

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
    role: callState.role,
    moveTo,
  };
};
