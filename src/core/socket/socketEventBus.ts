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

  socket.on('community:message', (data) => {
    console.log('[SocketEventBus] community:message received:', data);
    store.dispatch({ type: 'community/receiveCommunityMessage', payload: data });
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

  // 4.1 Typing & Read Receipts
  socket.on('chat:typing', (data) => {
    store.dispatch({ type: 'chat/userTyping', payload: data });
  });

  socket.on('message:read', (data) => {
    store.dispatch({ type: 'chat/messageRead', payload: data });
  });

  // 5. User Online Status
  socket.on('user:online', (data) => {
    store.dispatch({ type: 'presence/userOnline', payload: data });
  });

  socket.on('presence:friends:list', (data) => {
    // Expected to return { friends: [{ userId, status, lastSeen }, ...] }
    store.dispatch({ type: 'presence/friendsListUpdated', payload: data });
  });

  // 6. Dating Events
  socket.on('dating:like_received', (data) => {
    store.dispatch({ type: 'dating/likeReceived', payload: data });
  });

  socket.on('dating:super_like_received', (data) => {
    store.dispatch({ type: 'dating/likeReceived', payload: { ...data, isSuperLike: true } });
  });

  socket.on('dating:match', (data) => {
    store.dispatch({ type: 'dating/newMatchReceived', payload: data });
  });

  socket.on('user:offline', (data) => {
    store.dispatch({ type: 'presence/userOffline', payload: data });
  });

  // 6. Friend Events
  socket.on('friend:request-received', (data) => {
    console.log('[SocketEventBus] friend:request-received:', data);
    // Could dispatch to a notifications slice or friends slice
    store.dispatch({ type: 'friends/requestReceived', payload: data });
  });

  socket.on('friend:request-accepted', (data) => {
    console.log('[SocketEventBus] friend:request-accepted:', data);
    store.dispatch({ type: 'friends/requestAccepted', payload: data });
  });

  socket.on('friend:removed', (data) => {
    console.log('[SocketEventBus] friend:removed:', data);
    store.dispatch({ type: 'friends/friendRemoved', payload: data });
  });

  // 7. Incoming WebRTC Call
  socket.on('call:incoming', (data) => {
    console.log('[SocketEventBus] call:incoming:', data);
    store.dispatch({ type: 'calls/incomingCall', payload: data });
  });
}
