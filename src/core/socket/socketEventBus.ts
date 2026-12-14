import { socketClient } from './socketClient';
import { Store } from '@reduxjs/toolkit';
import { saveLocalMessage, deleteLocalChatAtomic } from '../storage/database';
import { syncDeletedChats, reconcileActiveChats } from '../../services/chatSyncService';

let incomingCallListener: ((data: any) => void) | null = null;
let callEndedListener: (() => void) | null = null;

export function registerIncomingCallListener(
  onCall: (data: any) => void,
  onEnd: () => void
) {
  incomingCallListener = onCall;
  callEndedListener = onEnd;
}

/**
  * Binds all call, chat, presence, and notification socket listeners to a socket instance
  */
export function bindSocketListeners(socket: any, store?: Store): void {
  if (!socket) return;

  // Re-bind call listeners to ensure incoming calls trigger UI modals
  socket.off('call:incoming');
  socket.off('call:ring');
  socket.off('call:ended');
  socket.off('call:rejected');
  socket.off('group:call:incoming');

  socket.on('call:incoming', (data: any) => {
    console.log('[SocketEventBus] call:incoming received:', data);
    if (incomingCallListener) incomingCallListener(data);
    if (store) store.dispatch({ type: 'calls/incomingCall', payload: data });
  });

  socket.on('call:ring', (data: any) => {
    console.log('[SocketEventBus] call:ring received:', data);
    if (incomingCallListener) incomingCallListener(data);
    if (store) store.dispatch({ type: 'calls/callRing', payload: data });
  });

  socket.on('call:rejected', (data: any) => {
    if (callEndedListener) callEndedListener();
    if (store) store.dispatch({ type: 'calls/callRejected', payload: data });
  });

  socket.on('call:ended', (data: any) => {
    if (callEndedListener) callEndedListener();
    if (store) store.dispatch({ type: 'calls/callEnded', payload: data });
  });

  socket.on('group:call:incoming', (data: any) => {
    console.log('[SocketEventBus] group:call:incoming received:', data);
    if (incomingCallListener) {
      incomingCallListener({
        callId: data.callId,
        callerId: data.callerId,
        callerName: data.callerName,
        callerAvatar: data.callerAvatar,
        callType: data.callType || 'audio',
        groupId: data.groupId,
        groupName: data.groupName || 'Group Call',
        isGroup: true,
      });
    }
    if (store) store.dispatch({ type: 'groups/callIncoming', payload: data });
  });
}

import { outboxService } from '../../services/outboxService';
import { updateOutboxItemStatus } from '../storage/database';

/**
 * Maps raw Socket.io events to Redux Store dispatch actions
 */
export function registerSocketEventBus(store: Store): void {
  const socket = socketClient.getSocket();
  if (!socket) {
    console.warn('[SocketEventBus] Socket instance unavailable for event registration.');
    return;
  }

  // Remove previously registered listeners to ensure idempotency across hot-reloads
  socket.off('chat:message');
  socket.off('chat:deleted');
  socket.off('message:delivery_receipt');
  socket.off('community:message');
  socket.off('message:reaction-updated');
  socket.off('message:edited');
  socket.off('message:deleted-for-everyone');
  socket.off('chat:typing');
  socket.off('message:read');
  socket.off('user:online');
  socket.off('presence:friends:list');
  socket.off('dating:like_received');
  socket.off('dating:super_like_received');
  socket.off('dating:match');
  socket.off('user:offline');
  socket.off('friend:request-received');
  socket.off('friend:request-accepted');
  socket.off('friend:removed');
  socket.off('call:incoming');
  socket.off('call:ring');
  socket.off('call:accepted');
  socket.off('connect');

  bindSocketListeners(socket, store);
  outboxService.setStore(store);

  let isSyncing = false;
  // Trigger outbox processor & chat sync automatically on socket connection/reconnection
  socket.on('connect', () => {
    console.log('[SocketEventBus] Socket connected/reconnected. Processing pending outbox & chat sync...');
    outboxService.processOutbox(store).catch((err) => console.warn('[SocketEventBus] Outbox reconnect error:', err));

    if (!isSyncing) {
      isSyncing = true;
      Promise.all([
        syncDeletedChats().catch((err) => console.warn('[SocketEventBus] syncDeletedChats warning:', err)),
        reconcileActiveChats().catch((err) => console.warn('[SocketEventBus] reconcileActiveChats warning:', err))
      ]).finally(() => {
        isSyncing = false;
      });
    }
  });

  // 1. New Message
  socket.on('chat:message', (data) => {
    console.log('[SocketEventBus] chat:message received:', data);
    const msg = data.message || data;
    const msgId = msg._id || msg.id;
    const clientMsgId = msg.clientMessageId;
    const chatId = data.chatId || msg.chat;
    const senderId = typeof msg.sender === 'object' ? (msg.sender._id || msg.sender.id) : msg.sender;

    if (msgId && chatId) {
      // 1. Persist message to local client SQLite database
      saveLocalMessage({
        id: msgId,
        chatId,
        senderId: senderId || 'unknown',
        content: msg.content || '',
        type: msg.type || 'text',
        mediaUrl: msg.mediaUrl || msg.fileUrl || '',
        status: 'delivered',
        timestamp: Date.now(),
      }).catch((err) => console.warn('[SocketEventBus] SQLite save warning:', err));

      // 2. Emit persistence ACK back to backend to trigger transient queue hard deletion
      socket.emit('message:persisted', {
        messageId: msgId,
        clientMessageId: clientMsgId || null,
        senderId,
      });
    }

    store.dispatch({ type: 'chat/messageReceived', payload: data });
  });

  // Chat Deleted Event
  socket.on('chat:deleted', (data: any) => {
    console.log('[SocketEventBus] chat:deleted received:', data);
    const chatId = data.chatId || data;
    if (chatId) {
      deleteLocalChatAtomic(chatId).catch((err) => console.warn('[SocketEventBus] deleteLocalChatAtomic warning:', err));
    }
    store.dispatch({ type: 'chat/chatDeleted', payload: data });
  });

  // Delivery Receipt (Recipient Persisted ACK)
  socket.on('message:delivery_receipt', (data) => {
    console.log('[SocketEventBus] message:delivery_receipt received:', data);
    const { messageId, clientMessageId, status } = data;
    const targetId = clientMessageId || messageId;
    if (targetId) {
      updateOutboxItemStatus(targetId, 'RECIPIENT_PERSISTED').catch(() => {});
      store.dispatch({
        type: 'chat/messageStatusUpdated',
        payload: { messageId: targetId, status: status || 'RECIPIENT_PERSISTED' }
      });
    }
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

  // 7. Call Events
  socket.on('call:incoming', (data) => {
    console.log('[SocketEventBus] call:incoming received:', data);
    if (incomingCallListener) incomingCallListener(data);
    store.dispatch({ type: 'calls/incomingCall', payload: data });
  });

  socket.on('call:ring', (data) => {
    console.log('[SocketEventBus] call:ring received:', data);
    if (incomingCallListener) incomingCallListener(data);
    store.dispatch({ type: 'calls/callRing', payload: data });
  });

  socket.on('call:accepted', (data) => {
    store.dispatch({ type: 'calls/callAccepted', payload: data });
  });

  socket.on('call:rejected', (data) => {
    if (callEndedListener) callEndedListener();
    store.dispatch({ type: 'calls/callRejected', payload: data });
  });

  socket.on('call:ended', (data) => {
    if (callEndedListener) callEndedListener();
    store.dispatch({ type: 'calls/callEnded', payload: data });
  });

  socket.on('call:missed', (data) => {
    if (callEndedListener) callEndedListener();
    store.dispatch({ type: 'calls/callMissed', payload: data });
  });

  socket.on('call:offer', (data) => {
    store.dispatch({ type: 'calls/callOffer', payload: data });
  });

  socket.on('call:answer', (data) => {
    store.dispatch({ type: 'calls/callAnswer', payload: data });
  });

  socket.on('call:ice-candidate', (data) => {
    store.dispatch({ type: 'calls/iceCandidate', payload: data });
  });

  // 8. Notification Events
  socket.on('notification:new', (data) => {
    store.dispatch({ type: 'notifications/push', payload: data });
  });

  socket.on('notification:read', (data) => {
    store.dispatch({ type: 'notifications/markRead', payload: data });
  });

  socket.on('notification:count:result', (data) => {
    store.dispatch({ type: 'notifications/setUnreadCount', payload: data });
  });

  // 9. Meeting Events
  socket.on('meeting:created', (data) => {
    store.dispatch({ type: 'meetings/created', payload: data });
  });

  socket.on('meeting:ended', (data) => {
    store.dispatch({ type: 'meetings/ended', payload: data });
  });

  socket.on('meeting:kicked', (data) => {
    store.dispatch({ type: 'meetings/kicked', payload: data });
  });

  socket.on('meeting:message', (data) => {
    store.dispatch({ type: 'meetings/messageReceived', payload: data });
  });

  socket.on('meeting:message-deleted', (data) => {
    store.dispatch({ type: 'meetings/messageDeleted', payload: data });
  });

  socket.on('meeting:poll-created', (data) => {
    store.dispatch({ type: 'meetings/pollCreated', payload: data });
  });

  socket.on('meeting:poll-voted', (data) => {
    store.dispatch({ type: 'meetings/pollVoted', payload: data });
  });

  socket.on('meeting:poll-ended', (data) => {
    store.dispatch({ type: 'meetings/pollEnded', payload: data });
  });

  socket.on('meeting:question-submitted', (data) => {
    store.dispatch({ type: 'meetings/questionSubmitted', payload: data });
  });

  socket.on('meeting:question-answered', (data) => {
    store.dispatch({ type: 'meetings/questionAnswered', payload: data });
  });

  socket.on('meeting:question-upvoted', (data) => {
    store.dispatch({ type: 'meetings/questionUpvoted', payload: data });
  });

  socket.on('meeting:recording-started', (data) => {
    store.dispatch({ type: 'meetings/recordingStarted', payload: data });
  });

  socket.on('meeting:recording-stopped', (data) => {
    store.dispatch({ type: 'meetings/recordingStopped', payload: data });
  });

  socket.on('meeting:force-muted', (data) => {
    store.dispatch({ type: 'meetings/forceMuted', payload: data });
  });

  socket.on('meeting:chat-cleared', (data) => {
    store.dispatch({ type: 'meetings/chatCleared', payload: data });
  });

  // 10. Group Events
  // Normalize incoming message payload: backend may send { message, groupId } or flat message with .group field
  const normalizeGroupMessage = (data: any) => ({
    groupId: data.groupId || data.group?._id || data.group || data.message?.group,
    message: data.message || data,
  });

  socket.on('group:message', (data) => {
    store.dispatch({ type: 'groups/messageReceived', payload: normalizeGroupMessage(data) });
  });

  socket.on('group:message:new', (data) => {
    store.dispatch({ type: 'groups/messageReceived', payload: normalizeGroupMessage(data) });
  });

  // Some backends emit just 'newGroupMessage'
  socket.on('newGroupMessage', (data) => {
    store.dispatch({ type: 'groups/messageReceived', payload: normalizeGroupMessage(data) });
  });

  socket.on('group:message:edited', (data) => {
    store.dispatch({ type: 'groups/messageEdited', payload: data });
  });

  socket.on('group:message:deleted', (data) => {
    store.dispatch({ type: 'groups/messageDeleted', payload: data });
  });

  socket.on('group:message:reaction', (data) => {
    store.dispatch({ type: 'groups/messageReaction', payload: data });
  });

  socket.on('group:typing', (data) => {
    store.dispatch({ type: 'groups/userTyping', payload: data });
  });

  socket.on('group:updated', (data) => {
    store.dispatch({ type: 'groups/groupUpdated', payload: data });
  });

  socket.on('group:member:added', (data) => {
    store.dispatch({ type: 'groups/memberAdded', payload: data });
  });

  socket.on('group:member:removed', (data) => {
    store.dispatch({ type: 'groups/memberRemoved', payload: data });
  });

  socket.on('group:member:online', (data) => {
    store.dispatch({ type: 'groups/memberOnline', payload: data });
  });

  socket.on('group:member:offline', (data) => {
    store.dispatch({ type: 'groups/memberOffline', payload: data });
  });

  socket.on('group:call:incoming', (data) => {
    console.log('[SocketEventBus] group:call:incoming received:', data);
    // Wake up the IncomingCallModal (same listener used for 1-on-1 calls)
    if (incomingCallListener) {
      incomingCallListener({
        callId: data.callId,
        callerId: data.callerId,
        callerName: data.callerName,
        callerAvatar: data.callerAvatar,
        callType: data.callType || 'audio',
        groupId: data.groupId,
        groupName: data.groupName || 'Group Call',
        isGroup: true,
      });
    }
    store.dispatch({ type: 'groups/callIncoming', payload: data });
  });

  socket.on('group:call:started', (data) => {
    store.dispatch({ type: 'groups/callStarted', payload: data });
  });

  socket.on('group:call:user-joined', (data) => {
    store.dispatch({ type: 'groups/callUserJoined', payload: data });
  });

  socket.on('group:call:user-left', (data) => {
    store.dispatch({ type: 'groups/callUserLeft', payload: data });
  });

  socket.on('group:call:ended', (data) => {
    store.dispatch({ type: 'groups/callEnded', payload: data });
  });

  // 10. Breakout Room Events
  socket.on('breakout:created', (room) => {
    console.log('[SocketEventBus] breakout:created received:', room);
    store.dispatch({ type: 'meetings/breakoutRoomCreated', payload: room });
  });

  socket.on('breakout:joined', (data) => {
    console.log('[SocketEventBus] breakout:joined received:', data);
    store.dispatch({ type: 'meetings/breakoutRoomJoined', payload: data });
  });

  socket.on('breakout:left', (data) => {
    console.log('[SocketEventBus] breakout:left received:', data);
    store.dispatch({ type: 'meetings/breakoutRoomLeft', payload: data });
  });

  socket.on('breakout:ended', (data) => {
    console.log('[SocketEventBus] breakout:ended received:', data);
    store.dispatch({ type: 'meetings/breakoutRoomEnded', payload: data });
  });

  // 11. Voice Channel Events
  socket.on('voice-channel:created', (data) => {
    store.dispatch({ type: 'voice/channelCreated', payload: data });
  });

  socket.on('voice-channel:updated', (data) => {
    store.dispatch({ type: 'voice/channelUpdated', payload: data });
  });

  socket.on('voice-channel:deleted', (data) => {
    store.dispatch({ type: 'voice/channelDeleted', payload: data });
  });

  socket.on('voice-channel:user-joined', (data) => {
    store.dispatch({ type: 'voice/userJoined', payload: data });
  });

  socket.on('voice-channel:user-left', (data) => {
    store.dispatch({ type: 'voice/userLeft', payload: data });
  });

  socket.on('voice:user-muted', (data) => {
    store.dispatch({ type: 'voice/userMuted', payload: data });
  });

  socket.on('voice:hand-raised', (data) => {
    store.dispatch({ type: 'voice/handRaised', payload: data });
  });

  socket.on('voice:hand-lowered', (data) => {
    store.dispatch({ type: 'voice/handLowered', payload: data });
  });

  socket.on('voice:speaking-status', (data) => {
    store.dispatch({ type: 'voice/speakingStatus', payload: data });
  });

  socket.on('voice:recording-started', (data) => {
    store.dispatch({ type: 'voice/recordingStarted', payload: data });
  });

  socket.on('voice:recording-stopped', (data) => {
    store.dispatch({ type: 'voice/recordingStopped', payload: data });
  });

  socket.on('voice:screen-share-status', (data) => {
    store.dispatch({ type: 'voice/screenShareStatus', payload: data });
  });

  // 12. Social / Follow Events
  socket.on('user:followed', (data) => {
    store.dispatch({ type: 'presence/userFollowed', payload: data });
  });

  socket.on('user:unfollowed', (data) => {
    store.dispatch({ type: 'presence/userUnfollowed', payload: data });
  });

  // 13. Auth token expiry — attempt silent HTTP refresh before logout
  let isRefreshingToken = false;
  socket.on('auth:token-expired', async () => {
    // Guard against duplicate auth:token-expired events while refresh is in flight
    if (isRefreshingToken) {
      console.log('[SocketEventBus] auth:token-expired received but refresh already in flight, ignoring');
      return;
    }

    isRefreshingToken = true;
    try {
      const { axiosClient, ENDPOINTS } = require('../api/axiosClient');
      const { getSecureItem, setSecureItem, removeSecureItem } = require('../storage/secureStore');
      const { socketClient } = require('./socketClient');

      const refreshToken = await getSecureItem('refreshToken');
      if (!refreshToken) {
        console.log('[SocketEventBus] No refresh token available, logging out');
        const { performCoordinatedLogout } = require('../api/axiosClient');
        performCoordinatedLogout(() => store.dispatch({ type: 'auth/tokenExpired' })).catch(() => {
          store.dispatch({ type: 'auth/tokenExpired' });
        });
        return;
      }

      // Attempt silent HTTP token refresh
      console.log('[SocketEventBus] Attempting silent token refresh...');
      const res = await axiosClient.post(
        `${require('../api/endpoints').getApiBaseUrl()}${ENDPOINTS.AUTH.REFRESH}`,
        { refreshToken },
        { timeout: 8000 }
      );

      const { accessToken, refreshToken: newRefreshToken } = res.data?.data || res.data || {};
      if (!accessToken) {
        throw new Error('Refresh response missing accessToken');
      }

      // Update SecureStore with new tokens
      await setSecureItem('accessToken', accessToken);
      if (newRefreshToken) {
        await setSecureItem('refreshToken', newRefreshToken);
      }

      // Update axiosClient default header
      axiosClient.defaults.headers.common.Authorization = `Bearer ${accessToken}`;

      // Emit auth:refresh on the socket to notify backend of new token
      const socket = socketClient.getSocket();
      if (socket && socket.connected) {
        socket.emit('auth:refresh', { accessToken });
        console.log('[SocketEventBus] Silent token refresh succeeded, emitted auth:refresh');
      } else {
        console.warn('[SocketEventBus] Silent refresh succeeded but socket not connected');
      }
    } catch (refreshErr) {
      console.error('[SocketEventBus] Silent token refresh failed:', refreshErr);
      // Refresh failed — perform coordinated logout
      try {
        const { performCoordinatedLogout } = require('../api/axiosClient');
        performCoordinatedLogout(() => store.dispatch({ type: 'auth/tokenExpired' })).catch(() => {
          store.dispatch({ type: 'auth/tokenExpired' });
        });
      } catch {
        store.dispatch({ type: 'auth/tokenExpired' });
      }
    } finally {
      isRefreshingToken = false;
    }
  });

  // 14. Whiteboard Events
  socket.on('whiteboard:invited', (data) => {
    store.dispatch({ type: 'meetings/whiteboardInvited', payload: data });
  });

  // 15. Post Real-Time Events
  socket.on('post:like', (data) => {
    console.log('[SocketEventBus] post:like received:', data);
    store.dispatch({ type: 'post/postLiked', payload: data });
  });
}
