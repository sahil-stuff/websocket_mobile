import { Audio } from 'expo-av';
import { axiosClient } from '../core/api/axiosClient';
import { ENDPOINTS } from '../core/api/endpoints';

// Safe optional import for react-native-webrtc
let mediaDevices: any = null;
let RTCPeerConnection: any = null;
let RTCSessionDescription: any = null;
let RTCIceCandidate: any = null;
let RTCView: any = null;

try {
  const webrtc = require('react-native-webrtc');
  mediaDevices = webrtc.mediaDevices;
  RTCPeerConnection = webrtc.RTCPeerConnection;
  RTCSessionDescription = webrtc.RTCSessionDescription;
  RTCIceCandidate = webrtc.RTCIceCandidate;
  RTCView = webrtc.RTCView;
} catch (e) {
  console.warn('[WebRTC] react-native-webrtc not available');
}

let InCallManager: any = null;
try {
  const incall = require('react-native-incall-manager');
  InCallManager = incall?.default || incall;
} catch (e) {
  console.warn('[WebRTC] react-native-incall-manager not available');
}

export { mediaDevices, RTCPeerConnection, RTCSessionDescription, RTCIceCandidate, RTCView };

export const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    // Free TURN relay servers — required for emulator↔physical device NAT traversal
    {
      urls: 'turn:openrelay.metered.ca:80',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turns:openrelay.metered.ca:443',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ],
};

/**
 * Fetch dynamic ICE servers from backend with 3s timeout, falling back to ICE_SERVERS.
 */
export async function fetchIceServers(): Promise<{ iceServers: any[] }> {
  try {
    const endpoint = (ENDPOINTS.CALLS as any)?.ICE_SERVERS || '/calls/ice-servers';
    const res = await axiosClient.get(endpoint, { timeout: 3000 });
    const servers = res?.data?.data?.iceServers ?? res?.data?.iceServers;
    if (Array.isArray(servers) && servers.length > 0) {
      return { iceServers: servers };
    }
  } catch (e) {
    console.warn('[WebRTC] fetchIceServers failed, falling back to static ICE_SERVERS:', e);
  }
  return ICE_SERVERS;
}

/**
 * Configure system audio mode for real-time WebRTC calls.
 * Uses native InCallManager when available, falling back to expo-av.
 */
export async function configureAudioMode(
  isSpeaker: boolean = true,
  mediaType?: 'audio' | 'video'
): Promise<void> {
  if (InCallManager && typeof InCallManager.start === 'function') {
    try {
      InCallManager.start({ media: mediaType || 'audio', auto: true });
      InCallManager.setKeepScreenOn?.(true);
      InCallManager.setForceSpeakerphoneOn?.(isSpeaker);
      return;
    } catch (e) {
      console.warn('[WebRTC] InCallManager setup failed, falling back to expo-av:', e);
    }
  }

  try {
    try {
      await Audio.requestPermissionsAsync();
    } catch {}
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: true,
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: !isSpeaker,
    });
  } catch (e) {
    console.warn('[WebRTC] Audio mode setup warning:', e);
  }
}

/**
 * Stop native InCallManager audio session cleanly on call end/cleanup.
 */
export function stopCallAudioMode(): void {
  try {
    if (InCallManager && typeof InCallManager.stop === 'function') {
      InCallManager.stop();
    }
  } catch (e) {
    console.warn('[WebRTC] stopCallAudioMode warning:', e);
  }
}

/**
 * Acquire local media stream with robust fallback.
 * Tries video (front camera) first if video call, falls back to audio-only if camera fails.
 */
export async function getLocalMediaStream(callType: 'audio' | 'video'): Promise<{
  stream: any | null;
  isVideoOff: boolean;
}> {
  if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') {
    return { stream: null, isVideoOff: true };
  }

  if (callType === 'audio') {
    try {
      const stream = await mediaDevices.getUserMedia({ audio: true, video: false });
      return { stream, isVideoOff: true };
    } catch (err) {
      console.warn('[WebRTC] getUserMedia audio error:', err);
      return { stream: null, isVideoOff: true };
    }
  }

  // Video call request: try front camera first, fallback to basic video, fallback to audio-only
  try {
    const stream = await mediaDevices.getUserMedia({
      audio: true,
      video: { facingMode: 'user' },
    });
    return { stream, isVideoOff: false };
  } catch (err1) {
    try {
      const stream = await mediaDevices.getUserMedia({ audio: true, video: true });
      return { stream, isVideoOff: false };
    } catch (err2) {
      console.warn('[WebRTC] getUserMedia camera fallback failed, trying audio-only:', err2);
      try {
        const stream = await mediaDevices.getUserMedia({ audio: true, video: false });
        return { stream, isVideoOff: true };
      } catch (err3) {
        console.error('[WebRTC] getUserMedia audio fallback failed:', err3);
        return { stream: null, isVideoOff: true };
      }
    }
  }
}

/**
 * Safely attach local tracks to a PeerConnection.
 * Prevents duplicating senders.
 */
export function attachLocalTracks(pc: any, stream: any): void {
  if (!pc || !stream) return;
  try {
    const senders = typeof pc.getSenders === 'function' ? pc.getSenders() : [];
    const tracks = typeof stream.getTracks === 'function' ? stream.getTracks() : [];
    tracks.forEach((track: any) => {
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
    console.warn('[WebRTC] attachLocalTracks error:', e);
  }
}

/**
 * Drain queued ICE candidates after remote description has been set.
 * Guards against InvalidStateError when remoteDescription is not yet set
 * (real react-native-webrtc throws if addIceCandidate is called before setRemoteDescription).
 */
export async function drainIceCandidateQueue(pc: any, candidates: any[]): Promise<void> {
  if (!pc || !RTCIceCandidate || !candidates || candidates.length === 0) return;
  // Guard: In real WebRTC, addIceCandidate throws InvalidStateError if remoteDescription is not set
  if (!pc.remoteDescription) {
    console.warn('[WebRTC] drainIceCandidateQueue: remoteDescription not set, skipping to avoid InvalidStateError');
    return;
  }
  for (const candidate of candidates) {
    try {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (e) {
      console.warn('[WebRTC] Failed adding queued ICE candidate:', e);
    }
  }
}
