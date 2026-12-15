const fs = require('fs');

let content = fs.readFileSync('/home/shahid/projects/WebSocket-Mobile/src/hooks/useCallManager.ts', 'utf8');

// 1. Replace the socket capture and add boundListenersRef
content = content.replace(
  `const iceCandidateQueue = useRef<Map<string, any[]>>(new Map());
  const socket = socketClient.getSocket();`,
  `const iceCandidateQueue = useRef<Map<string, any[]>>(new Map());
  // Socket listeners bound to current socket instance — re-bound on reconnect
  const boundListenersRef = useRef<Set<{ event: string; handler: Function }>>(new Set());`
);

// 2. Replace the socket effect with reconnect-safe version
const oldEffectStart = `// ─── Socket events ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!socket) return;

    const handleUserJoined`;

const newEffectStart = `// ─── Socket events — reconnect-safe ────────────────────────────────────────────
  useEffect(() => {
    // Get current socket dynamically (always up-to-date after reconnect)
    const socket = socketClient.getSocket();
    if (!socket) return;

    // Track all bound listeners for cleanup on unmount or socket swap
    const boundListeners = boundListenersRef.current;
    boundListeners.clear();

    // Helper to bind a listener and track it for cleanup
    const bind = (event: string, handler: Function) => {
      socket.on(event, handler);
      boundListeners.add({ event, handler });
    };

    const handleUserJoined`;

content = content.replace(oldEffectStart, newEffectStart);

// 3. Replace socket.emit in handleUserJoined
content = content.replace(
  `const targetCallId = callIdRef.current || callState.callId;
              if (socket && targetCallId) {
                if (isVoiceChannel) {
                  socket.emit('voice:offer', { channelId: targetCallId, offer, targetUserId: uid });
                } else {
                  socket.emit('call:offer', { callId: targetCallId, offer, to: uid });
                }
              }`,
  `const targetCallId = callIdRef.current || callState.callId;
              // Get fresh socket for emit (may have reconnected)
              const currentSocket = socketClient.getSocket();
              if (currentSocket && targetCallId) {
                if (isVoiceChannel) {
                  currentSocket.emit('voice:offer', { channelId: targetCallId, offer, targetUserId: uid });
                } else {
                  currentSocket.emit('call:offer', { callId: targetCallId, offer, to: uid });
                }
              }`
);

// 4. Replace the socket.on/off section with bind/unbind and reconnect handler
const oldSocketOnSection = `    // Always register spatial:move-made when isVoiceChannel — the SpatialRoomView
    // uses roomModeState locally, and the hook must be ready for when it switches.
    if (isVoiceChannel) {
      socket.on('spatial:move-made', handleMoveMade);
    }

    socket.on(isVoiceChannel ? 'voice:user-joined' : 'call:user-joined', handleUserJoined);
    socket.on('voice-channel:user-joined', handleUserJoined);
    socket.on(isVoiceChannel ? 'voice:user-left' : 'call:user-left', handleUserLeft);
    socket.on('voice-channel:user-left', handleUserLeft);
    socket.on('voice:role-updated', handleRoleUpdated);
    socket.on('voice:access-granted', handleRoleUpdated);
    socket.on('voice:participant-promoted', handleRoleUpdated);
    socket.on('voice:participant-demoted', handleRoleUpdated);
    socket.on('voice:user-role-changed', handleRoleUpdated);
    socket.on(isVoiceChannel ? 'voice:offer' : 'call:offer', handleOffer);
    socket.on(isVoiceChannel ? 'voice:answer' : 'call:answer', handleAnswer);
    socket.on(isVoiceChannel ? 'voice:ice-candidate' : 'call:ice-candidate', handleIceCandidate);
    socket.on(isVoiceChannel ? 'channel:ended' : 'call:ended', handleCallEnded);
    socket.on(isVoiceChannel ? 'voice:joined' : 'call:joined', handleJoined);
    socket.on('call:accepted', handleCallAccepted);
    socket.on('call:rejected', handleCallRejected);
    socket.on('call:initiated', handleCallInitiated);
    if (!isVoiceChannel) {
      socket.on('call:cancelled', handleCallCancelled);
    }
    socket.on(isVoiceChannel ? 'voice:video-status' : 'call:video-toggled', handleVideoToggled);
    socket.on(isVoiceChannel ? 'voice:user-muted' : 'call:audio-toggled', handleAudioToggled);
    socket.on('voice:participant-muted', handleAudioToggled);

    return () => {
      if (isVoiceChannel) {
        socket.off('spatial:move-made', handleMoveMade);
      }
      socket.off(isVoiceChannel ? 'voice:user-joined' : 'call:user-joined', handleUserJoined);
      socket.off('voice-channel:user-joined', handleUserJoined);
      socket.off(isVoiceChannel ? 'voice:user-left' : 'call:user-left', handleUserLeft);
      socket.off('voice-channel:user-left', handleUserLeft);
      socket.off('voice:role-updated', handleRoleUpdated);
      socket.off('voice:access-granted', handleRoleUpdated);
      socket.off('voice:participant-promoted', handleRoleUpdated);
      socket.off('voice:participant-demoted', handleRoleUpdated);
      socket.off('voice:user-role-changed', handleRoleUpdated);
      socket.off(isVoiceChannel ? 'voice:offer' : 'call:offer', handleOffer);
      socket.off(isVoiceChannel ? 'voice:answer' : 'call:answer', handleAnswer);
      socket.off(isVoiceChannel ? 'voice:ice-candidate' : 'call:ice-candidate', handleIceCandidate);
      socket.off(isVoiceChannel ? 'channel:ended' : 'call:ended', handleCallEnded);
      socket.off(isVoiceChannel ? 'voice:joined' : 'call:joined', handleJoined);
      socket.off('call:accepted', handleCallAccepted);
      socket.off('call:rejected', handleCallRejected);
      socket.off('call:initiated', handleCallInitiated);
      if (!isVoiceChannel) {
        socket.off('call:cancelled', handleCallCancelled);
      }
      socket.off(isVoiceChannel ? 'voice:video-status' : 'call:video-toggled', handleVideoToggled);
      socket.off(isVoiceChannel ? 'voice:user-muted' : 'call:audio-toggled', handleAudioToggled);
      socket.off('voice:participant-muted', handleAudioToggled);
    };
  }, [socket, callState.callId, currentUser?._id]);`;

const newSocketOnSection = `    // Bind all call listeners
    if (isVoiceChannel) {
      bind('spatial:move-made', handleMoveMade);
    }

    bind(isVoiceChannel ? 'voice:user-joined' : 'call:user-joined', handleUserJoined);
    bind('voice-channel:user-joined', handleUserJoined);
    bind(isVoiceChannel ? 'voice:user-left' : 'call:user-left', handleUserLeft);
    bind('voice-channel:user-left', handleUserLeft);
    bind('voice:role-updated', handleRoleUpdated);
    bind('voice:access-granted', handleRoleUpdated);
    bind('voice:participant-promoted', handleRoleUpdated);
    bind('voice:participant-demoted', handleRoleUpdated);
    bind('voice:user-role-changed', handleRoleUpdated);
    bind(isVoiceChannel ? 'voice:offer' : 'call:offer', handleOffer);
    bind(isVoiceChannel ? 'voice:answer' : 'call:answer', handleAnswer);
    bind(isVoiceChannel ? 'voice:ice-candidate' : 'call:ice-candidate', handleIceCandidate);
    bind(isVoiceChannel ? 'channel:ended' : 'call:ended', handleCallEnded);
    bind(isVoiceChannel ? 'voice:joined' : 'call:joined', handleJoined);
    bind('call:accepted', handleCallAccepted);
    bind('call:rejected', handleCallRejected);
    bind('call:initiated', handleCallInitiated);
    if (!isVoiceChannel) {
      bind('call:cancelled', handleCallCancelled);
    }
    bind(isVoiceChannel ? 'voice:video-status' : 'call:video-toggled', handleVideoToggled);
    bind(isVoiceChannel ? 'voice:user-muted' : 'call:audio-toggled', handleAudioToggled);
    bind('voice:participant-muted', handleAudioToggled);

    // Re-bind listeners on socket reconnect
    const handleReconnect = () => {
      console.log('[CallManager] Socket reconnected — re-binding call listeners');
      // Unbind old listeners first (they're on the old socket instance)
      boundListeners.forEach(({ event, handler }) => {
        socket.off(event, handler);
      });
      boundListeners.clear();
      
      // Re-bind all listeners on the new socket
      if (isVoiceChannel) {
        bind('spatial:move-made', handleMoveMade);
      }
      bind(isVoiceChannel ? 'voice:user-joined' : 'call:user-joined', handleUserJoined);
      bind('voice-channel:user-joined', handleUserJoined);
      bind(isVoiceChannel ? 'voice:user-left' : 'call:user-left', handleUserLeft);
      bind('voice-channel:user-left', handleUserLeft);
      bind('voice:role-updated', handleRoleUpdated);
      bind('voice:access-granted', handleRoleUpdated);
      bind('voice:participant-promoted', handleRoleUpdated);
      bind('voice:participant-demoted', handleRoleUpdated);
      bind('voice:user-role-changed', handleRoleUpdated);
      bind(isVoiceChannel ? 'voice:offer' : 'call:offer', handleOffer);
      bind(isVoiceChannel ? 'voice:answer' : 'call:answer', handleAnswer);
      bind(isVoiceChannel ? 'voice:ice-candidate' : 'call:ice-candidate', handleIceCandidate);
      bind(isVoiceChannel ? 'channel:ended' : 'call:ended', handleCallEnded);
      bind(isVoiceChannel ? 'voice:joined' : 'call:joined', handleJoined);
      bind('call:accepted', handleCallAccepted);
      bind('call:rejected', handleCallRejected);
      bind('call:initiated', handleCallInitiated);
      if (!isVoiceChannel) {
        bind('call:cancelled', handleCallCancelled);
      }
      bind(isVoiceChannel ? 'voice:video-status' : 'call:video-toggled', handleVideoToggled);
      bind(isVoiceChannel ? 'voice:user-muted' : 'call:audio-toggled', handleAudioToggled);
      bind('voice:participant-muted', handleAudioToggled);
    };

    socket.on('connect', handleReconnect);

    return () => {
      // Remove reconnect handler
      socket.off('connect', handleReconnect);
      
      // Remove all bound listeners
      boundListeners.forEach(({ event, handler }) => {
        socket.off(event, handler);
      });
      boundListeners.clear();
    };
  }, [callState.callId, currentUser?._id, isVoiceChannel, roomMode]);`;

content = content.replace(oldSocketOnSection, newSocketOnSection);

// 5. Replace socket.emit in getOrCreatePC
content = content.replace(
  `pc.onicecandidate = (event: any) => {
        if (event.candidate && socket && callIdRef.current) {
          if (isVoiceChannel) {
            socket.emit('voice:ice-candidate', {
              channelId: callIdRef.current,
              candidate: event.candidate.toJSON(),
              targetUserId: participantId,
            });
          } else {
            socket.emit('call:ice-candidate', {
              callId: callIdRef.current,
              candidate: event.candidate.toJSON(),
              to: participantId,
            });
          }
        }
      };`, 
  `pc.onicecandidate = (event: any) => {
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
      };`
);

// 6. Replace socket.emit in handleIncomingOffer
content = content.replace(
  `const targetCallId = callIdRef.current || callState.callId;
    if (socket && targetCallId) {
      if (isVoiceChannel) {
        // Backend expects: { channelId, answer, targetUserId }
        socket.emit('voice:answer', { channelId: targetCallId, answer, targetUserId: from });
      } else {
        socket.emit('call:answer', { callId: targetCallId, answer, to: from });
      }
    }
  }, [getOrCreatePC, socket, callState.callId, attachLocalTracks, startDurationTimer]);`, 
  `const targetCallId = callIdRef.current || callState.callId;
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
  }, [getOrCreatePC, callState.callId, attachLocalTracks, startDurationTimer]);`
);

// 7. Replace socket.emit in initiateCall
content = content.replace(
  `callIdRef.current = newCallId;
      setCallState(prev => ({ ...prev, callId: newCallId, status: 'ringing' }));
      socket?.emit('call:initiate', { recipientId, callType: type, chatId, callId: newCallId });
    } catch (error: any) {
      setCallState(prev => ({ ...prev, status: 'failed', error: error.message }));
      throw error;
    }
  }, [currentUser, getUserMedia, socket]);`, 
  `callIdRef.current = newCallId;
      setCallState(prev => ({ ...prev, callId: newCallId, status: 'ringing' }));
      const currentSocket = socketClient.getSocket();
      if (currentSocket) {
        currentSocket.emit('call:initiate', { recipientId, callType: type, chatId, callId: newCallId });
      }
    } catch (error: any) {
      setCallState(prev => ({ ...prev, status: 'failed', error: error.message }));
      throw error;
    }
  }, [currentUser, getUserMedia]);`
);

// 8. Replace socket.emit in joinCall
content = content.replace(
  `console.warn('[CallManager] Audio stream capture warning on dev/emulator:', mediaErr);
      }

      if (isVoiceChannel) {
        socket?.emit('voice-channel:join-room', joinCallId);
        socket?.emit('voice:join', { channelId: joinCallId });
        setCallState(prev => ({ ...prev, status: 'connected', error: null }));
        startDurationTimer();
      } else {
        socket?.emit('call:accept', { callId: joinCallId });
        setCallState(prev => ({ ...prev, status: 'connecting' }));
      }
    } catch (error: any) {
      if (callIdRef.current) {
        socket?.emit('call:reject', { callId: callIdRef.current, reason: 'failed' });
      }
      setCallState(prev => ({ ...prev, status: 'failed', error: error.message }));
      throw error;
    }
  }, [currentUser, getUserMedia, socket, callState.callType]);`, 
  `console.warn('[CallManager] Audio stream capture warning on dev/emulator:', mediaErr);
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
  }, [currentUser, getUserMedia, callState.callType]);`
);

// 9. Replace socket.emit in leaveCall
content = content.replace(
  `const leaveCall = useCallback(async () => {
    const { callId: currentCallId } = callState;
    cleanup();
    if (currentCallId) {
      if (isVoiceChannel) {
        socket?.emit('voice:leave', { roomId: currentCallId, channelId: currentCallId });
        socket?.emit('voice-channel:leave-room', currentCallId);
      } else {
        socket?.emit('call:leave', { callId: currentCallId });
      }
    }
    setCallState(prev => ({ ...prev, status: 'ended', callId: null }));
  }, [callState.callId, socket, cleanup, isVoiceChannel]);`, 
  `const leaveCall = useCallback(async () => {
    const { callId: currentCallId } = callState;
    cleanup();
    if (currentCallId) {
      const currentSocket = socketClient.getSocket();
      if (currentSocket) {
        if (isVoiceChannel) {
          currentSocket.emit('voice:leave', { roomId: currentCallId, channelId: currentCallId });
          currentSocket.emit('voice-channel:leave-room', currentCallId);
        } else {
          currentSocket.emit('call:leave', { callId: currentCallId });
        }
      }
    }
    setCallState(prev => ({ ...prev, status: 'ended', callId: null }));
  }, [callState.callId, cleanup, isVoiceChannel]);`
);

// 10. Replace socket.emit in toggleMute
content = content.replace(
  `const toggleMute = useCallback(() => {
    const { localStream, callId: currentCallId } = callState;
    if (!localStream) return;
    try {
      const track = localStream.getAudioTracks()[0];
      if (track) {
        track.enabled = !track.enabled;
        const muted = !track.enabled;
        setCallState(prev => ({ ...prev, isMuted: muted }));
        if (isVoiceChannel) {
          socket?.emit('voice:mute-status', { channelId: currentCallId, isMuted: muted });
        } else {
          socket?.emit('call:toggle-audio', { callId: currentCallId, enabled: track.enabled });
        }
      }
    } catch {}
  }, [callState.localStream, callState.callId, socket, isVoiceChannel]);`, 
  `const toggleMute = useCallback(() => {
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
  }, [callState.localStream, callState.callId, isVoiceChannel]);`
);

// 11. Replace socket.emit in toggleVideo
content = content.replace(
  `const toggleVideo = useCallback(() => {
    const { localStream, callId: currentCallId } = callState;
    if (!localStream) return;
    try {
      const track = localStream.getVideoTracks()[0];
      if (track) {
        track.enabled = !track.enabled;
        const videoOff = !track.enabled;
        setCallState(prev => ({ ...prev, isVideoOff: videoOff }));
        if (isVoiceChannel) {
          socket?.emit('voice:video-status', { channelId: currentCallId, isVideoEnabled: !videoOff });
        } else {
          socket?.emit('call:toggle-video', { callId: currentCallId, enabled: track.enabled });
        }
      }
    } catch {}
  }, [callState.localStream, callState.callId, socket, isVoiceChannel]);`, 
  `const toggleVideo = useCallback(() => {
    const { localStream, callId: currentCallId } = callState;
    if (!localStream) return;
    try {
      const track = localStream.getVideoTracks()[0];
      if (track) {
        track.enabled = !track.enabled;
        const videoOff = !track.enabled;
        setCallState(prev => ({ ...prev, isVideoOff: videoOff }));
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
  }, [callState.localStream, callState.callId, isVoiceChannel]);`
);

// 12. Replace socket.emit in moveTo
content = content.replace(
  `const moveTo = useCallback((x: number, y: number) => {
    if (!socket || !callState.callId) return;
    socket.emit('spatial:move', { callId: callState.callId, x, y });
  }, [socket, callState.callId]);`, 
  `const moveTo = useCallback((x: number, y: number) => {
    if (!callState.callId) return;
    const currentSocket = socketClient.getSocket();
    if (!currentSocket) return;
    currentSocket.emit('spatial:move', { callId: callState.callId, x, y });
  }, [callState.callId]);`
);

// 13. Replace socket.emit in changeRole
const oldChangeRole = `const changeRole = useCallback(async (newRole: CallRole) => {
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
                if (isVoiceChannel) {
                  socket.emit('voice:offer', {
                    channelId: callState.callId,
                    offer,
                    targetUserId: participantId
                  });
                } else {
                  socket.emit('call:offer', {
                    callId: callState.callId,
                    offer,
                    to: participantId
                  });
                }
              }
            } catch(e) {}
          });
          socket?.emit(isVoiceChannel ? 'voice:toggle-audio' : 'call:toggle-audio', {
            callId: callState.callId,
            channelId: callState.callId,
            enabled: true
          });
          if (callState.callType === 'video') {
            socket?.emit('call:toggle-video', { callId: callState.callId, enabled: true });
          }
        }
      }
    }
  }, [callState.role, callState.localStream, callState.callType, callState.callId, socket, getUserMedia]);`;

const newChangeRole = `const changeRole = useCallback(async (newRole: CallRole) => {
    const prevRole = callState.role;
    if (prevRole === newRole) return;

    setCallState(prev => ({ ...prev, role: newRole }));

    if (newRole === 'listener' && prevRole !== 'listener') {
      if (callState.localStream) {
        try { callState.localStream.getTracks().forEach((t: any) => t.stop()); } catch {}
        setCallState(prev => ({ ...prev, localStream: null, isMuted: true, isVideoOff: true }));
        const currentSocket = socketClient.getSocket();
        if (currentSocket) {
          currentSocket.emit('call:toggle-audio', { callId: callState.callId, enabled: false });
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
            currentSocket.emit(isVoiceChannel ? 'voice:toggle-audio' : 'call:toggle-audio', {
              callId: callState.callId,
              channelId: callState.callId,
              enabled: true
            });
            if (callState.callType === 'video') {
              currentSocket.emit('call:toggle-video', { callId: callState.callId, enabled: true });
            }
          }
        }
      }
    }
  }, [callState.role, callState.localStream, callState.callType, callState.callId, getUserMedia]);`;

content = content.replace(oldChangeRole, newChangeRole);

fs.writeFileSync('/home/shahid/projects/WebSocket-Mobile/src/hooks/useCallManager.ts', content);
console.log('Done!');
