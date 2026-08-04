import { socketClient } from './socketClient';
import { Store } from '@reduxjs/toolkit';

/**
 * Maps raw Socket.io events to Redux Store dispatch actions
 */
export function registerSocketEventBus(store: Store): void {
  const socket = socketClient.getSocket();
  if (!socket) {
    console.warn('[SocketEventBus] Socket instance unavailable for event registration.');
    return;
  }

  // 1. New Message
  socket.on('chat:message', (data) => {
    console.log('[SocketEventBus] chat:message received:', data);
    store.dispatch({ type: 'chat/messageReceived', payload: data });
  });

  // 2. Message Reaction Updated
  socket.on('message:reaction-updated', (data) => {
    console.log('[SocketEventBus] message:reaction-updated:', data);
    store.dispatch({ type: 'chat/reactionUpdated', payload: data });
  });

  // 3. Message Edited
  socket.on('message:edited', (data) => {
    console.log('[SocketEventBus] message:edited:', data);
    store.dispatch({ type: 'chat/messageEdited', payload: data });
  });

  // 4. Message Deleted for Everyone
  socket.on('message:deleted-for-everyone', (data) => {
    console.log('[SocketEventBus] message:deleted-for-everyone:', data);
    store.dispatch({ type: 'chat/messageDeleted', payload: data });
  });

  // 5. User Online Status
  socket.on('user:online', (data) => {
    store.dispatch({ type: 'presence/userOnline', payload: data });
  });

  socket.on('user:offline', (data) => {
    store.dispatch({ type: 'presence/userOffline', payload: data });
  });

  // 6. Incoming WebRTC Call
  socket.on('call:incoming', (data) => {
    console.log('[SocketEventBus] call:incoming:', data);
    store.dispatch({ type: 'calls/incomingCall', payload: data });
  });
}
