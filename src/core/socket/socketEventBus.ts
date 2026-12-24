import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { socketClient } from './socketClient';
import { Store } from '@reduxjs/toolkit';
import { saveLocalMessage, deleteLocalChatAtomic } from '../storage/database';
import { syncDeletedChats, reconcileActiveChats } from '../../services/chatSyncService';
import { refreshAccessToken } from '../auth/tokenRefresh';
import { getSessionGeneration } from '../auth/sessionLifecycle';
import { axiosClient, performCoordinatedLogout } from '../api/axiosClient';

let incomingCallListener: ((data: any) => void) | null = null;
let callEndedListener: (() => void) | null = null;

// Track ONLY listeners owned by the event bus so re-binding never wipes useCallManager, useRealTime, or Dating listeners
const callBusHandlersBySocket = new WeakMap<object, Array<[string, (...args: any[]) => void]>>();
const mainBusHandlersBySocket = new WeakMap<object, Array<[string, (...args: any[]) => void]>>();

// Schedule local OS notification when app is backgrounded/inactive
function scheduleBackgroundOSNotification(opts: {
  title: string;
  body: string;
  channelId: 'calls' | 'messages' | 'social' | 'reminders';
  data?: Record<string, any>;
}): void {
  if (AppState.currentState === 'active') return;
  try {
    Notifications.scheduleNotificationAsync({
      content: {
        title: opts.title,
        body: opts.body,
        sound: true,
        data: opts.data || {},
        ...(Platform.OS === 'android'
          ? {
              channelId: opts.channelId,
              priority:
                opts.channelId === 'calls'
                  ? Notifications.AndroidNotificationPriority.MAX
                  : Notifications.AndroidNotificationPriority.HIGH,
            }
          : {}),
      } as any,
      trigger: null,
    }).catch((err) => {
      console.warn('[SocketEventBus] Local OS notification schedule error:', err);
    });
  } catch (err) {
    console.warn('[SocketEventBus] Local OS notification error:', err);
  }
}

export function detachTrackedBusHandlers(
  socket: any,
  registry: WeakMap<object, Array<[string, (...args: any[]) => void]>>
): void {
  if (!socket || typeof socket !== 'object') return;
  const prev = registry.get(socket);
  if (prev) {
    for (const [ev, fn] of prev) {
      socket.off?.(ev, fn);
    }
  }
  registry.set(socket, []);
}

export function bindTrackedBusHandler(
  socket: any,
  registry: WeakMap<object, Array<[string, (...args: any[]) => void]>>,
  event: string,
  handler: (...args: any[]) => void
): void {
  if (!socket || typeof socket !== 'object') return;
  const list = registry.get(socket) || [];
  list.push([event, handler]);
  registry.set(socket, list);
  socket.on(event, handler);
}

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

  // Detach only prior event-bus call handlers (preserving IncomingCallModal & useCallManager listeners)
  detachTrackedBusHandlers(socket, callBusHandlersBySocket);

  bindTrackedBusHandler(socket, callBusHandlersBySocket, 'call:incoming', (data: any) => {
    console.log('[SocketEventBus] call:incoming received:', data);
    if (incomingCallListener) incomingCallListener(data);
    if (store) store.dispatch({ type: 'calls/incomingCall', payload: data });
    scheduleBackgroundOSNotification({
      title: 'Incoming Call',
      body: `${data?.callerName || 'Someone'} is calling you`,
      channelId: 'calls',
      data: { type: 'call', ...data },
    });
  });

  bindTrackedBusHandler(socket, callBusHandlersBySocket, 'call:ring', (data: any) => {
    console.log('[SocketEventBus] call:ring received:', data);
    if (incomingCallListener) incomingCallListener(data);
    if (store) store.dispatch({ type: 'calls/callRing', payload: data });
    scheduleBackgroundOSNotification({
      title: 'Incoming Call',
      body: `${data?.callerName || 'Someone'} is calling you`,
      channelId: 'calls',
      data: { type: 'call', ...data },
    });
  });

  bindTrackedBusHandler(socket, callBusHandlersBySocket, 'call:rejected', (data: any) => {
    if (callEndedListener) callEndedListener();
    if (store) store.dispatch({ type: 'calls/callRejected', payload: data });
  });

  bindTrackedBusHandler(socket, callBusHandlersBySocket, 'call:ended', (data: any) => {
    if (callEndedListener) callEndedListener();
    if (store) store.dispatch({ type: 'calls/callEnded', payload: data });
  });

  bindTrackedBusHandler(socket, callBusHandlersBySocket, 'group:call:incoming', (data: any) => {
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
    scheduleBackgroundOSNotification({
      title: data?.groupName || 'Group Call',
      body: `${data?.callerName || 'Someone'} started a group call`,
      channelId: 'calls',
      data: { type: 'group_call', ...data },
    });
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

  // Remove only previously registered event-bus listeners (never wipe external screen/hook listeners)
  detachTrackedBusHandlers(socket, mainBusHandlersBySocket);
  const onBus = (ev: string, fn: (...args: any[]) => void) =>
    bindTrackedBusHandler(socket, mainBusHandlersBySocket, ev, fn);

  bindSocketListeners(socket, store);
  outboxService.setStore(store);

  let isSyncing = false;
  // Trigger outbox processor & chat sync automatically on socket connection/reconnection
  onBus('connect', () => {
    console.log('[SocketEventBus] Socket connected/reconnected. Processing pending outbox & chat sync...');
    socket.emit('call:check-pending');
    socket.emit('group:call:check-pending');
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

  if (socket.connected) {
    socket.emit('call:check-pending');
    socket.emit('group:call:check-pending');
  }

  // 1. New Message
  onBus('chat:message', (data) => {
    console.log('[SocketEventBus] chat:message received:', data);
    const msg = data.message || data;
    const msgId = msg._id || msg.id;
    const clientMsgId = msg.clientMessageId;
    const chatId = data.chatId || msg.chat;
    const senderId = typeof msg.sender === 'object' ? (msg.sender._id || msg.sender.id) : msg.sender;

    const myUserId = store.getState()?.auth?.user?._id || store.getState()?.auth?.user?.id;
    const isFromMe = Boolean(myUserId && senderId && String(senderId) === String(myUserId));

    if (msgId && chatId) {
      // 1. Persist message to local client SQLite database without fabricating 'delivered' for own sent messages
      saveLocalMessage({
        id: msgId,
        chatId,
        senderId: senderId || 'unknown',
        content: msg.content || '',
        type: msg.type || 'text',
        mediaUrl: msg.mediaUrl || msg.fileUrl || '',
        status: isFromMe ? (msg.status || 'sent') : 'delivered',
        timestamp: Date.now(),
      }).catch((err) => console.warn('[SocketEventBus] SQLite save warning:', err));

      // 2. Emit persistence ACK ONLY when this device is a recipient (never self-ACK sender's own message)
      if (!isFromMe) {
        socket.emit('message:persisted', {
          messageId: msgId,
          clientMessageId: clientMsgId || null,
          senderId,
        });
      }
    }

    store.dispatch({ type: 'chat/messageReceived', payload: { ...data, isFromMe } });

    // OS notification for backgrounded incoming message
    if (!isFromMe) {
      const senderName =
        (typeof msg.sender === 'object' ? msg.sender?.name || msg.sender?.handle : null) ||
        data.senderName ||
        'New Message';
      scheduleBackgroundOSNotification({
        title: senderName,
        body: msg.content || 'Sent an attachment',
        channelId: 'messages',
        data: { type: 'message', chatId, messageId: msgId },
      });
    }
  });

  // Chat Deleted Event
  onBus('chat:deleted', (data: any) => {
    console.log('[SocketEventBus] chat:deleted received:', data);
    const chatId = data.chatId || data;
    if (chatId) {
      deleteLocalChatAtomic(chatId).catch((err) => console.warn('[SocketEventBus] deleteLocalChatAtomic warning:', err));
    }
    store.dispatch({ type: 'chat/chatDeleted', payload: data });
  });

  // Delivery Receipt (Recipient Persisted ACK)
  onBus('message:delivery_receipt', (data) => {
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

  onBus('community:message', (data) => {
    console.log('[SocketEventBus] community:message received:', data);
    store.dispatch({ type: 'community/receiveCommunityMessage', payload: data });
  });

  // 2. Message Reaction Updated
  onBus('message:reaction-updated', (data) => {
    console.log('[SocketEventBus] message:reaction-updated:', data);
    store.dispatch({ type: 'chat/reactionUpdated', payload: data });
  });

  // 3. Message Edited
  onBus('message:edited', (data) => {
    console.log('[SocketEventBus] message:edited:', data);
    store.dispatch({ type: 'chat/messageEdited', payload: data });
  });

  // 4. Message Deleted for Everyone
  onBus('message:deleted-for-everyone', (data) => {
    console.log('[SocketEventBus] message:deleted-for-everyone:', data);
    store.dispatch({ type: 'chat/messageDeleted', payload: data });
  });

  // 4.1 Typing & Read Receipts
  onBus('chat:typing', (data) => {
    store.dispatch({ type: 'chat/userTyping', payload: data });
  });

  onBus('message:read', (data) => {
    store.dispatch({ type: 'chat/messageRead', payload: data });
  });

  // 5. User Online Status
  onBus('user:online', (data) => {
    store.dispatch({ type: 'presence/userOnline', payload: data });
  });

  onBus('presence:friends:list', (data) => {
    // Expected to return { friends: [{ userId, status, lastSeen }, ...] }
    store.dispatch({ type: 'presence/friendsListUpdated', payload: data });
  });

  // 6. Dating Events
  onBus('dating:like_received', (data) => {
    store.dispatch({ type: 'dating/likeReceived', payload: data });
  });

  onBus('dating:super_like_received', (data) => {
    store.dispatch({ type: 'dating/likeReceived', payload: { ...data, isSuperLike: true } });
  });

  onBus('dating:match', (data) => {
    store.dispatch({ type: 'dating/newMatchReceived', payload: data });
  });

  onBus('user:offline', (data) => {
    store.dispatch({ type: 'presence/userOffline', payload: data });
  });

  // 6. Friend Events
  onBus('friend:request-received', (data) => {
    console.log('[SocketEventBus] friend:request-received:', data);
    // Could dispatch to a notifications slice or friends slice
    store.dispatch({ type: 'friends/requestReceived', payload: data });
    const requesterName = data?.from?.name || data?.sender?.name || data?.name || 'Someone';
    scheduleBackgroundOSNotification({
      title: 'Friend Request',
      body: `${requesterName} sent you a friend request`,
      channelId: 'social',
      data: { type: 'friend_request', ...data },
    });
  });

  onBus('friend:request-accepted', (data) => {
    console.log('[SocketEventBus] friend:request-accepted:', data);
    store.dispatch({ type: 'friends/requestAccepted', payload: data });
  });

  onBus('friend:removed', (data) => {
    console.log('[SocketEventBus] friend:removed:', data);
    store.dispatch({ type: 'friends/friendRemoved', payload: data });
  });

  // 7. Call Events
  onBus('call:incoming', (data) => {
    console.log('[SocketEventBus] call:incoming received:', data);
    if (incomingCallListener) incomingCallListener(data);
    store.dispatch({ type: 'calls/incomingCall', payload: data });
    scheduleBackgroundOSNotification({
      title: 'Incoming Call',
      body: `${data?.callerName || 'Someone'} is calling you`,
      channelId: 'calls',
      data: { type: 'call', ...data },
    });
  });

  onBus('call:ring', (data) => {
    console.log('[SocketEventBus] call:ring received:', data);
    if (incomingCallListener) incomingCallListener(data);
    store.dispatch({ type: 'calls/callRing', payload: data });
    scheduleBackgroundOSNotification({
      title: 'Incoming Call',
      body: `${data?.callerName || 'Someone'} is calling you`,
      channelId: 'calls',
      data: { type: 'call', ...data },
    });
  });

  onBus('call:accepted', (data) => {
    store.dispatch({ type: 'calls/callAccepted', payload: data });
  });

  onBus('call:rejected', (data) => {
    if (callEndedListener) callEndedListener();
    store.dispatch({ type: 'calls/callRejected', payload: data });
  });

  onBus('call:ended', (data) => {
    if (callEndedListener) callEndedListener();
    store.dispatch({ type: 'calls/callEnded', payload: data });
  });

  onBus('call:missed', (data) => {
    if (callEndedListener) callEndedListener();
    store.dispatch({ type: 'calls/callMissed', payload: data });
  });

  onBus('call:offer', (data) => {
    store.dispatch({ type: 'calls/callOffer', payload: data });
  });

  onBus('call:answer', (data) => {
    store.dispatch({ type: 'calls/callAnswer', payload: data });
  });

  onBus('call:ice-candidate', (data) => {
    store.dispatch({ type: 'calls/iceCandidate', payload: data });
  });

  // 8. Notification Events
  onBus('notification:new', (data) => {
    store.dispatch({ type: 'notifications/push', payload: data });
    // Schedule local OS notification when backgrounded for posts, stories, reminders, social
    const notifType = data?.type || data?.category || 'social';
    const channelId = notifType === 'reminder' || notifType === 'reminders' ? 'reminders' : 'social';
    const defaultTitle =
      notifType === 'post'
        ? 'New Post'
        : notifType === 'story'
        ? 'New Story'
        : notifType === 'reminder' || notifType === 'reminders'
        ? 'Reminder'
        : notifType === 'friend_request'
        ? 'Friend Request'
        : 'New Notification';
    scheduleBackgroundOSNotification({
      title: data?.title || defaultTitle,
      body: data?.message || data?.text || 'You have a new update',
      channelId,
      data: { type: notifType, ...data },
    });
  });

  onBus('notification:updated', (data) => {
    store.dispatch({ type: 'notifications/updated', payload: data });
  });

  onBus('notification:read', (data) => {
    store.dispatch({ type: 'notifications/markRead', payload: data });
  });

  onBus('notification:deleted', (data) => {
    store.dispatch({ type: 'notifications/deleted', payload: data });
  });

  onBus('notification:count:result', (data) => {
    store.dispatch({ type: 'notifications/setUnreadCount', payload: data });
  });

  // 9. Meeting Events
  onBus('meeting:created', (data) => {
    store.dispatch({ type: 'meetings/created', payload: data });
  });

  onBus('meeting:ended', (data) => {
    store.dispatch({ type: 'meetings/ended', payload: data });
  });

  onBus('meeting:kicked', (data) => {
    store.dispatch({ type: 'meetings/kicked', payload: data });
  });

  onBus('meeting:message', (data) => {
    store.dispatch({ type: 'meetings/messageReceived', payload: data });
  });

  onBus('meeting:message-deleted', (data) => {
    store.dispatch({ type: 'meetings/messageDeleted', payload: data });
  });

  onBus('meeting:poll-created', (data) => {
    store.dispatch({ type: 'meetings/pollCreated', payload: data });
  });

  onBus('meeting:poll-voted', (data) => {
    store.dispatch({ type: 'meetings/pollVoted', payload: data });
  });

  onBus('meeting:poll-ended', (data) => {
    store.dispatch({ type: 'meetings/pollEnded', payload: data });
  });

  onBus('meeting:question-submitted', (data) => {
    store.dispatch({ type: 'meetings/questionSubmitted', payload: data });
  });

  onBus('meeting:question-answered', (data) => {
    store.dispatch({ type: 'meetings/questionAnswered', payload: data });
  });

  onBus('meeting:question-upvoted', (data) => {
    store.dispatch({ type: 'meetings/questionUpvoted', payload: data });
  });

  onBus('meeting:recording-started', (data) => {
    store.dispatch({ type: 'meetings/recordingStarted', payload: data });
  });

  onBus('meeting:recording-stopped', (data) => {
    store.dispatch({ type: 'meetings/recordingStopped', payload: data });
  });

  onBus('meeting:force-muted', (data) => {
    store.dispatch({ type: 'meetings/forceMuted', payload: data });
  });

  onBus('meeting:chat-cleared', (data) => {
    store.dispatch({ type: 'meetings/chatCleared', payload: data });
  });

  // 10. Group Events
  // Normalize incoming message payload: backend may send { message, groupId } or flat message with .group field
  const normalizeGroupMessage = (data: any) => ({
    groupId: data.groupId || data.group?._id || data.group || data.message?.group,
    message: data.message || data,
  });

  onBus('group:message', (data) => {
    const normalized = normalizeGroupMessage(data);
    store.dispatch({ type: 'groups/messageReceived', payload: normalized });
    const myId = store.getState()?.auth?.user?._id || store.getState()?.auth?.user?.id;
    const senderId = typeof normalized.message?.sender === 'object' ? (normalized.message.sender._id || normalized.message.sender.id) : normalized.message?.sender;
    if (!myId || !senderId || String(senderId) !== String(myId)) {
      scheduleBackgroundOSNotification({
        title: normalized.message?.sender?.name || 'Group Message',
        body: normalized.message?.content || 'New group message',
        channelId: 'messages',
        data: { type: 'group_message', groupId: normalized.groupId },
      });
    }
  });

  onBus('group:message:new', (data) => {
    const normalized = normalizeGroupMessage(data);
    store.dispatch({ type: 'groups/messageReceived', payload: normalized });
    const myId = store.getState()?.auth?.user?._id || store.getState()?.auth?.user?.id;
    const senderId = typeof normalized.message?.sender === 'object' ? (normalized.message.sender._id || normalized.message.sender.id) : normalized.message?.sender;
    if (!myId || !senderId || String(senderId) !== String(myId)) {
      scheduleBackgroundOSNotification({
        title: normalized.message?.sender?.name || 'Group Message',
        body: normalized.message?.content || 'New group message',
        channelId: 'messages',
        data: { type: 'group_message', groupId: normalized.groupId },
      });
    }
  });

  // Some backends emit just 'newGroupMessage'
  onBus('newGroupMessage', (data) => {
    const normalized = normalizeGroupMessage(data);
    store.dispatch({ type: 'groups/messageReceived', payload: normalized });
    const myId = store.getState()?.auth?.user?._id || store.getState()?.auth?.user?.id;
    const senderId = typeof normalized.message?.sender === 'object' ? (normalized.message.sender._id || normalized.message.sender.id) : normalized.message?.sender;
    if (!myId || !senderId || String(senderId) !== String(myId)) {
      scheduleBackgroundOSNotification({
        title: normalized.message?.sender?.name || 'Group Message',
        body: normalized.message?.content || 'New group message',
        channelId: 'messages',
        data: { type: 'group_message', groupId: normalized.groupId },
      });
    }
  });

  onBus('group:message:edited', (data) => {
    store.dispatch({ type: 'groups/messageEdited', payload: data });
  });

  onBus('group:message:deleted', (data) => {
    store.dispatch({ type: 'groups/messageDeleted', payload: data });
  });

  onBus('group:message:reaction', (data) => {
    store.dispatch({ type: 'groups/messageReaction', payload: data });
  });

  onBus('group:typing', (data) => {
    store.dispatch({ type: 'groups/userTyping', payload: data });
  });

  onBus('group:updated', (data) => {
    store.dispatch({ type: 'groups/groupUpdated', payload: data });
  });

  onBus('group:member:added', (data) => {
    store.dispatch({ type: 'groups/memberAdded', payload: data });
  });

  onBus('group:member:removed', (data) => {
    store.dispatch({ type: 'groups/memberRemoved', payload: data });
  });

  onBus('group:member:online', (data) => {
    store.dispatch({ type: 'groups/memberOnline', payload: data });
  });

  onBus('group:member:offline', (data) => {
    store.dispatch({ type: 'groups/memberOffline', payload: data });
  });

  onBus('group:call:incoming', (data) => {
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
    scheduleBackgroundOSNotification({
      title: data?.groupName || 'Group Call',
      body: `${data?.callerName || 'Someone'} started a group call`,
      channelId: 'calls',
      data: { type: 'group_call', ...data },
    });
  });

  onBus('group:call:started', (data) => {
    store.dispatch({ type: 'groups/callStarted', payload: data });
  });

  onBus('group:call:user-joined', (data) => {
    store.dispatch({ type: 'groups/callUserJoined', payload: data });
  });

  onBus('group:call:user-left', (data) => {
    store.dispatch({ type: 'groups/callUserLeft', payload: data });
  });

  onBus('group:call:ended', (data) => {
    store.dispatch({ type: 'groups/callEnded', payload: data });
  });

  // 10. Breakout Room Events
  onBus('breakout:created', (room) => {
    console.log('[SocketEventBus] breakout:created received:', room);
    store.dispatch({ type: 'meetings/breakoutRoomCreated', payload: room });
  });

  onBus('breakout:joined', (data) => {
    console.log('[SocketEventBus] breakout:joined received:', data);
    store.dispatch({ type: 'meetings/breakoutRoomJoined', payload: data });
  });

  onBus('breakout:left', (data) => {
    console.log('[SocketEventBus] breakout:left received:', data);
    store.dispatch({ type: 'meetings/breakoutRoomLeft', payload: data });
  });

  onBus('breakout:ended', (data) => {
    console.log('[SocketEventBus] breakout:ended received:', data);
    store.dispatch({ type: 'meetings/breakoutRoomEnded', payload: data });
  });

  // 11. Voice Channel Events
  onBus('voice-channel:created', (data) => {
    store.dispatch({ type: 'voice/channelCreated', payload: data });
  });

  onBus('voice-channel:updated', (data) => {
    store.dispatch({ type: 'voice/channelUpdated', payload: data });
  });

  onBus('voice-channel:deleted', (data) => {
    store.dispatch({ type: 'voice/channelDeleted', payload: data });
  });

  onBus('voice-channel:user-joined', (data) => {
    store.dispatch({ type: 'voice/userJoined', payload: data });
  });

  onBus('voice-channel:user-left', (data) => {
    store.dispatch({ type: 'voice/userLeft', payload: data });
  });

  onBus('voice:user-muted', (data) => {
    store.dispatch({ type: 'voice/userMuted', payload: data });
  });

  onBus('voice:hand-raised', (data) => {
    store.dispatch({ type: 'voice/handRaised', payload: data });
  });

  onBus('voice:hand-lowered', (data) => {
    store.dispatch({ type: 'voice/handLowered', payload: data });
  });

  onBus('voice:speaking-status', (data) => {
    store.dispatch({ type: 'voice/speakingStatus', payload: data });
  });

  onBus('voice:recording-started', (data) => {
    store.dispatch({ type: 'voice/recordingStarted', payload: data });
  });

  onBus('voice:recording-stopped', (data) => {
    store.dispatch({ type: 'voice/recordingStopped', payload: data });
  });

  onBus('voice:screen-share-status', (data) => {
    store.dispatch({ type: 'voice/screenShareStatus', payload: data });
  });

  // 12. Social / Follow Events
  onBus('user:followed', (data) => {
    store.dispatch({ type: 'presence/userFollowed', payload: data });
  });

  onBus('user:unfollowed', (data) => {
    store.dispatch({ type: 'presence/userUnfollowed', payload: data });
  });

  // 13. Auth token expiry — attempt silent HTTP refresh via shared single-flight refreshAccessToken
  onBus('auth:token-expired', async () => {
    const requestGen = getSessionGeneration();
    try {
      console.log('[SocketEventBus] auth:token-expired received, attempting shared token refresh...');
      const accessToken = await refreshAccessToken();

      if (requestGen !== getSessionGeneration()) {
        console.log('[SocketEventBus] Session invalidated during refresh; skipping auth:refresh emit');
        return;
      }

      axiosClient.defaults.headers.common.Authorization = `Bearer ${accessToken}`;

      const currentSocket = socketClient.getSocket();
      if (currentSocket && currentSocket.connected) {
        currentSocket.emit('auth:refresh', { accessToken });
        console.log('[SocketEventBus] Silent token refresh succeeded, emitted auth:refresh');
      } else {
        console.warn('[SocketEventBus] Silent refresh succeeded but socket not connected');
      }
    } catch (refreshErr) {
      if (requestGen !== getSessionGeneration()) {
        console.log('[SocketEventBus] Session already invalidated during refresh; skipping logout dispatch');
        return;
      }
      console.error('[SocketEventBus] Silent token refresh failed:', refreshErr);
      performCoordinatedLogout(() => store.dispatch({ type: 'auth/tokenExpired' })).catch(() => {
        store.dispatch({ type: 'auth/tokenExpired' });
      });
    }
  });

  // 14. Whiteboard Events
  onBus('whiteboard:invited', (data) => {
    store.dispatch({ type: 'meetings/whiteboardInvited', payload: data });
  });

  // 15. Post Real-Time Events
  onBus('post:like', (data) => {
    console.log('[SocketEventBus] post:like received:', data);
    store.dispatch({ type: 'post/postLiked', payload: data });
  });
}
