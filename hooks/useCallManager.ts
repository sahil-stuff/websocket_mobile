import { useState, useEffect } from 'react';
import { socketClient } from '../src/core/socket/socketClient';

export function useCallManager(roomId: string, initialType: 'audio' | 'video' = 'video') {
  const [callDuration, setCallDuration] = useState(0);
  const [callStatus, setCallStatus] = useState<'connecting' | 'ringing' | 'connected' | 'ended'>('connecting');
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(initialType === 'audio');
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);

  // Simulate call connection lifecycle
  useEffect(() => {
    let timer: NodeJS.Timeout;
    
    if (callStatus === 'connecting') {
      timer = setTimeout(() => setCallStatus('ringing'), 1500);
    } else if (callStatus === 'ringing') {
      timer = setTimeout(() => setCallStatus('connected'), 3000); // Simulate answer
    }
    
    return () => clearTimeout(timer);
  }, [callStatus]);

  // Handle duration counter
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (callStatus === 'connected') {
      interval = setInterval(() => setCallDuration(prev => prev + 1), 1000);
    }
    return () => clearInterval(interval);
  }, [callStatus]);

  // Format duration
  const formatDuration = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const toggleMute = () => setIsMuted(prev => !prev);
  const toggleVideo = () => setIsVideoOff(prev => !prev);
  const toggleSpeaker = () => setIsSpeakerOn(prev => !prev);
  const endCall = () => setCallStatus('ended');

  return {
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
  };
}
