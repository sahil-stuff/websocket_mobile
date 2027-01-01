import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, KeyboardAvoidingView,
  Platform, Alert, ScrollView, Image, Modal, TouchableWithoutFeedback,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDispatch, useSelector } from 'react-redux';
import { Feather, MaterialIcons, Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { uploadMedia } from '../../../../src/core/api/uploadMedia';
import { getMediaUrl } from '../../../../src/utils/mediaUtils';
import { RootState, AppDispatch } from '../../../../src/store';
import {
  fetchGroupDetail,
  fetchGroupMembers,
  fetchGroupMessages,
  sendGroupMessage,
  messageReceived,
  messageDeleted as groupMessageDeleted,
  messageReaction as groupMessageReaction,
} from '../../../../src/features/groups/groupSlice';
import { socketClient } from '../../../../src/core/socket/socketClient';
import { retrySendMessage } from '../../../../src/features/chat/chatSlice';
import { axiosClient } from '../../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../../src/core/api/endpoints';
import GIFPickerModal from '../../../../src/components/stories/GIFPickerModal';
import { useToast } from '../../../../src/context/ToastContext';
import { useAlert } from '../../../../src/context/AlertContext';
import { useUserProfileNavigation } from '../../../../src/hooks/useUserProfileNavigation';

function resolveGroupRole(group: any, currentUser: any): 'owner' | 'admin' | 'moderator' | 'member' {
  const myId = String(currentUser?._id || currentUser?.id || '');
  if (!myId || !group) return 'member';
  const ownerId = String(group.owner?._id || group.owner || group.createdBy?._id || group.createdBy || '');
  if (ownerId && ownerId === myId) return 'owner';
  const memberEntry = (group.members || []).find((m: any) => {
    const u = m?.user && typeof m.user === 'object' ? m.user : m;
    const uid = String(u?._id || u?.id || u?.userId || m?._id || m?.userId || '');
    return uid === myId;
  });
  if (memberEntry?.role) return memberEntry.role;
  if (Array.isArray(group.admins) && group.admins.some((a: any) => String(a?._id || a) === myId)) {
    return 'admin';
  }
  return 'member';
}

const EMPTY_MESSAGES: any[] = [];
const EMPTY_TYPING: any[] = [];

const renderMessageStatusIcon = (item: any, onRetry?: (msg: any) => void) => {
  const status = String(item?.status || '').toLowerCase();
  const isRead = item?.read === true || status === 'read';
  const ageMs = item?.createdAt ? (Date.now() - new Date(item.createdAt).getTime()) : 0;
  const isTimeout = (status === 'local_pending' || status === 'sending') && ageMs > 10000;

  if (status === 'failed' || isTimeout) {
    return (
      <TouchableOpacity
        onPress={(e) => {
          e.stopPropagation?.();
          if (onRetry) onRetry(item);
        }}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 4, paddingVertical: 1, backgroundColor: 'rgba(239, 68, 68, 0.15)', borderRadius: 6 }}
      >
        <MaterialIcons name="error-outline" size={13} color="#ef4444" />
        <Text style={{ color: '#ef4444', fontSize: 10, fontWeight: 'bold' }}>Retry</Text>
      </TouchableOpacity>
    );
  }
  if (status === 'local_pending' || status === 'sending') {
    return <MaterialIcons name="access-time" size={13} color="rgba(255,255,255,0.5)" />;
  }
  if (isRead) {
    return <MaterialIcons name="done-all" size={13} color="#38bdf8" />;
  }
  if (status === 'delivered' || status === 'recipient_persisted') {
    return <MaterialIcons name="done-all" size={13} color="rgba(255,255,255,0.7)" />;
  }
  return <MaterialIcons name="done" size={13} color="rgba(255,255,255,0.7)" />;
};

export default function GroupChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const dispatch = useDispatch<AppDispatch>();
  const router = useRouter();
  const { showSuccess, showError, showInfo } = useToast();
  const { showConfirm } = useAlert();
  const { navigateToProfile } = useUserProfileNavigation();
  const flatListRef = useRef<FlatList>(null);
  const inputRef = useRef<TextInput>(null);
  const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isSocketConnected, setIsSocketConnected] = useState(socketClient.isConnected());
  const [, setStatusTick] = useState(0);

  useEffect(() => {
    const checkConnection = () => {
      setIsSocketConnected(socketClient.isConnected());
      setStatusTick(t => t + 1);
    };
    checkConnection();
    const interval = setInterval(checkConnection, 3000);
    return () => clearInterval(interval);
  }, []);

  const handleRetryMessage = useCallback((item: any) => {
    if (item?.content) {
      dispatch(sendGroupMessage({ groupId: id, content: item.content }));
      showInfo('Retrying group message...');
    }
  }, [dispatch, id, showInfo]);

  const currentUser = useSelector((s: RootState) => s.auth.user);
  const group = useSelector((s: RootState) => s.groups.currentGroup);
  const rawMessages = useSelector((s: RootState) => s.groups.messages[id]);
  const messages = rawMessages || EMPTY_MESSAGES;
  const rawTyping = useSelector((s: RootState) => s.groups.typingUsers[id]);
  const typingUsers = rawTyping || EMPTY_TYPING;

  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [replyingTo, setReplyingTo] = useState<any>(null);
  const [selectedMessage, setSelectedMessage] = useState<any>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [pinnedMessage, setPinnedMessage] = useState<any>(null);

  useEffect(() => {
    setPinnedMessage(group?.pinnedMessage || null);
  }, [group?.pinnedMessage]);

  // Reverse messages for inverted FlatList
  const reversedMessages = [...messages].reverse();

  // ─── Lifecycle ──────────────────────────────────────────────────────────────

  useEffect(() => {
    if (!id) return;
    dispatch(fetchGroupDetail(id));
    dispatch(fetchGroupMembers(id));
    dispatch(fetchGroupMessages(id));

    return socketClient.onSocketChange((socket) => {
      if (!socket) return;

      const joinGroup = () => socket.emit('group:join', { groupId: id });
      if (socket.connected) joinGroup();
      socket.on('connect', joinGroup);

      const onGroupMessage = (data: any) => {
        const groupId = data.groupId || data.group?._id || data.group || data.message?.group;
        const message = data.message || data;
        if (groupId === id || !groupId) {
          dispatch(messageReceived({ groupId: id, message }));
        }
      };

      const onGroupMessagePinned = (data: any) => {
        const msg = data?.message || data?.pinnedMessage || null;
        if (msg) setPinnedMessage(msg);
        dispatch(fetchGroupDetail(id));
      };

      const onGroupMessageUnpinned = () => {
        setPinnedMessage(null);
        dispatch(fetchGroupDetail(id));
      };

      socket.on('group:message', onGroupMessage);
      socket.on('group:message:new', onGroupMessage);
      socket.on('newGroupMessage', onGroupMessage);
      socket.on('group:message:pinned', onGroupMessagePinned);
      socket.on('group:message:unpinned', onGroupMessageUnpinned);

      return () => {
        socket.off('connect', joinGroup);
        socket.emit('group:leave', { groupId: id });
        socket.off('group:message', onGroupMessage);
        socket.off('group:message:new', onGroupMessage);
        socket.off('newGroupMessage', onGroupMessage);
        socket.off('group:message:pinned', onGroupMessagePinned);
        socket.off('group:message:unpinned', onGroupMessageUnpinned);
      };
    });
  }, [id, dispatch]);

  // ─── Helpers ────────────────────────────────────────────────────────────────

  const emitTyping = () => {
    const socket = socketClient.getSocket();
    if (!socket) return;
    socket.emit('group:typing', { groupId: id, isTyping: true });
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => {
      socket.emit('group:typing', { groupId: id, isTyping: false });
    }, 2000);
  };

  const handleSend = async () => {
    const text = inputText.trim();
    if (!text || sending) return;

    setSending(true);
    const replyToId = replyingTo?._id;
    setInputText('');
    setReplyingTo(null);
    setShowEmojiPicker(false);

    try {
      await dispatch(sendGroupMessage({ groupId: id, content: text, replyTo: replyToId })).unwrap();
    } catch (e: any) {
      showError(e || 'Failed to send message');
      setInputText(text);
    } finally {
      setSending(false);
    }
  };

  const handleAttachMedia = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        setSending(true);
        const uri = result.assets[0].uri;
        const response = await uploadMedia(uri);
        const fileUrl = response?.data?.url || response?.fileUrl || response?.url || response?.filePath || (typeof response === 'string' ? response : '');
        await dispatch(sendGroupMessage({
          groupId: id,
          content: 'Sent an image',
          fileUrl,
          type: 'image',
        })).unwrap();
      }
    } catch (error) {
      showError('Failed to upload image.');
    } finally {
      setSending(false);
    }
  };

  // ─── Message Action Menu handlers ───────────────────────────────────────────

  const handleMessageAction = async (action: string) => {
    const msg = selectedMessage;
    setSelectedMessage(null);

    if (!msg) return;

    if (action === 'reply') {
      setReplyingTo(msg);
      setTimeout(() => inputRef.current?.focus(), 100);
      return;
    }

    if (action === 'copy') {
      await Clipboard.setStringAsync(msg.content || '');
      showSuccess('Message copied to clipboard');
      return;
    }

    if (action.startsWith('react:')) {
      const emoji = action.split(':')[1];
      try {
        const res = await axiosClient.post(ENDPOINTS.GROUPS.REACT_MESSAGE(id, msg._id), { emoji });
        const reactions = res.data?.data?.reactions || res.data?.reactions || [];
        dispatch(groupMessageReaction({ groupId: id, messageId: msg._id, reactions }));
      } catch {
        showError('Failed to react to message');
      }
      return;
    }

    if (action === 'delete_me') {
      try {
        await axiosClient.delete(`${ENDPOINTS.GROUPS.DELETE_MESSAGE(id, msg._id)}?deleteFor=me`);
        dispatch(groupMessageDeleted({ groupId: id, messageId: msg._id }));
      } catch {
        showError('Failed to delete message');
      }
      return;
    }

    if (action === 'delete_everyone') {
      try {
        await axiosClient.delete(`/groups/${id}/messages/${msg._id}`);
        dispatch(groupMessageDeleted({ groupId: id, messageId: msg._id }));
        if (pinnedMessage && String(pinnedMessage._id || pinnedMessage.id) === String(msg._id)) {
          setPinnedMessage(null);
        }
        showSuccess('Message deleted for everyone');
      } catch {
        showError('Failed to delete message for everyone');
      }
      return;
    }

    if (action === 'pin' || action === 'unpin') {
      try {
        if (action === 'unpin') {
          await axiosClient.delete(`/groups/${id}/messages/${msg._id}/pin`);
          setPinnedMessage(null);
          showSuccess('Announcement unpinned');
        } else {
          await axiosClient.post(`/groups/${id}/messages/${msg._id}/pin`);
          setPinnedMessage(msg);
          showSuccess('Announcement pinned');
        }
        dispatch(fetchGroupDetail(id));
      } catch (e: any) {
        showError(e?.response?.data?.message || 'Failed to update pinned message');
      }
      return;
    }

    if (action === 'forward') {
      await Clipboard.setStringAsync(msg.content || '');
      showSuccess('Message copied to share');
      return;
    }

    if (action === 'star') {
      try {
        await axiosClient.post(`/messages/${msg._id}/star`);
        showSuccess('Message starred.');
      } catch {
        // ignore
      }
      return;
    }

    if (action === 'clear_chat') {
      showInfo('Group chat history cannot be cleared in this version');
      return;
    }
  };

  // ─── Render Helpers ──────────────────────────────────────────────────────────

  const formatTime = (dateStr: string) =>
    dateStr ? new Date(dateStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';

  const resolveSenderName = (sender: any) => {
    if (!sender) return 'User';
    if (typeof sender === 'string') {
      if (sender === currentUser?._id || sender === currentUser?.id) return currentUser?.name || 'You';
      return 'User';
    }
    return sender.name || sender.displayName || sender.username || (sender.handle ? `@${sender.handle.replace(/^@+/, '')}` : '') || (sender.email ? sender.email.split('@')[0] : '') || 'User';
  };

  const renderMessage = useCallback(({ item }: { item: any }) => {
    const senderId = typeof item.sender === 'string' ? item.sender : (item.sender?._id || item.senderId);
    const isMe = senderId === currentUser?._id;
    const hasReply = !!item.replyTo;
    const reactions = item.reactions || [];
    const senderName = resolveSenderName(item.sender);
    const replyAuthorName = item.replyTo && typeof item.replyTo === 'object' ? resolveSenderName(item.replyTo.sender) : 'Reply';

    return (
      <TouchableOpacity
        activeOpacity={0.8}
        onLongPress={() => setSelectedMessage(item)}
        delayLongPress={200}
        style={[s.msgRow, isMe && s.msgRowMe]}
      >
        {/* Avatar for others */}
        {!isMe && (
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => navigateToProfile(item.sender)}
            style={s.msgAvatar}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={`View ${senderName}'s profile`}
            accessibilityHint="Navigates to sender profile"
          >
            <Text style={s.msgAvatarText}>{senderName?.[0]?.toUpperCase() || '?'}</Text>
          </TouchableOpacity>
        )}

        <View style={{ maxWidth: '72%' }}>
          {/* Reply quote */}
          {hasReply && (
            <View style={[s.replyQuote, isMe ? s.replyQuoteMe : s.replyQuoteThem]}>
              <Text style={s.replyQuoteAuthor} numberOfLines={1}>
                {replyAuthorName}
              </Text>
              <Text style={s.replyQuoteText} numberOfLines={1}>
                {typeof item.replyTo === 'object' ? item.replyTo.content : ''}
              </Text>
            </View>
          )}

          <View style={[s.bubble, isMe ? s.bubbleMe : s.bubbleThem]}>
            {!isMe && (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => navigateToProfile(item.sender)}
                hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={`View ${senderName}'s profile`}
                accessibilityHint="Navigates to sender profile"
              >
                <Text style={s.senderName}>{senderName}</Text>
              </TouchableOpacity>
            )}
            {Boolean(item.fileUrl || (item.attachments && item.attachments[0]?.url) || (item.type === 'image' && item.content?.startsWith('http'))) && (
              <Image
                source={{ uri: getMediaUrl(item.fileUrl || item.attachments?.[0]?.url || item.content) }}
                style={s.msgImage}
              />
            )}
            <Text style={s.msgText}>{item.content}</Text>
            <View style={s.msgFooter}>
              <Text style={s.msgTime}>{formatTime(item.createdAt)}</Text>
              {isMe && renderMessageStatusIcon(item, handleRetryMessage)}
            </View>
          </View>

          {/* Reactions row */}
          {reactions.length > 0 && (
            <View style={[s.reactionsRow, isMe && s.reactionsRowMe]}>
              {reactions.slice(0, 5).map((r: any, i: number) => (
                <View key={i} style={s.reactionChip}>
                  <Text style={s.reactionEmoji}>{r.emoji}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  }, [currentUser?._id]);

  // ─── Render ──────────────────────────────────────────────────────────────────

  if (!group && messages.length === 0) {
    return (
      <View style={[s.root, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color="#0d59f2" />
      </View>
    );
  }

  const currentUserRole = resolveGroupRole(group, currentUser);
  const canModerateMessages =
    currentUserRole === 'owner' || currentUserRole === 'admin' || currentUserRole === 'moderator';
  const myId = String(currentUser?._id || currentUser?.id || '');
  const myMemberRecord = (group?.members || []).find((m: any) => {
    const u = m?.user && typeof m.user === 'object' ? m.user : m;
    const uid = String(u?._id || u?.id || u?.userId || m?._id || m?.userId || '');
    return myId && uid === myId;
  });
  const isChatMuted = Boolean(myMemberRecord?.isChatMuted);
  const whoCanSendMessages = group?.settings?.whoCanSendMessages || 'all';
  const canSendMessages =
    !isChatMuted &&
    (whoCanSendMessages === 'owner'
      ? currentUserRole === 'owner'
      : whoCanSendMessages === 'admins'
        ? currentUserRole === 'owner' || currentUserRole === 'admin'
        : true);

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      {/* ── Header ── */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Feather name="arrow-left" size={22} color="#f1f5f9" />
        </TouchableOpacity>

        <TouchableOpacity
          style={s.headerInfo}
          onPress={() => router.push(`/(tabs)/chats/groups/settings/${id}` as any)}
        >
          <View style={s.headerAvatar}>
            <Text style={s.headerAvatarText}>{group?.name?.[0]?.toUpperCase() || 'G'}</Text>
          </View>
          <View>
            <Text style={s.headerName} numberOfLines={1}>{group?.name || 'Group'}</Text>
            <Text style={s.headerMeta}>{(group?.members?.length || group?.memberCount || 0)} members</Text>
          </View>
        </TouchableOpacity>

        {/* Call & Settings Buttons */}
        <View style={s.headerActions}>
          <TouchableOpacity
            style={s.headerBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() => router.push(`/(tabs)/chats/groups/call/${id}?mode=initiate&type=audio` as any)}
          >
            <MaterialIcons name="call" size={20} color="#22c55e" />
          </TouchableOpacity>
          <TouchableOpacity
            style={s.headerBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() => router.push(`/(tabs)/chats/groups/call/${id}?mode=initiate&type=video` as any)}
          >
            <MaterialIcons name="videocam" size={20} color="#3b82f6" />
          </TouchableOpacity>
          <TouchableOpacity
            style={s.headerBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() => router.push(`/(tabs)/chats/groups/settings/${id}` as any)}
          >
            <Feather name="settings" size={18} color="#94a3b8" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Real-time Connection Status Banner */}
      {!isSocketConnected && (
        <View style={{ backgroundColor: '#dc2626', paddingVertical: 4, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <MaterialIcons name="cloud-off" size={13} color="#ffffff" />
          <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: 'bold' }}>
            Connecting to server... (offline mode)
          </Text>
        </View>
      )}

      {/* Pinned Announcement Banner */}
      {pinnedMessage && (
        <View style={s.pinnedBanner}>
          <MaterialIcons name="push-pin" size={16} color="#f59e0b" />
          <View style={{ flex: 1 }}>
            <Text style={s.pinnedBannerLabel}>Pinned Announcement</Text>
            <Text style={s.pinnedBannerText} numberOfLines={1}>
              {pinnedMessage.content || 'Pinned message'}
            </Text>
          </View>
          {canModerateMessages && (
            <TouchableOpacity
              onPress={async () => {
                const pId = pinnedMessage._id || pinnedMessage.id;
                if (!pId) return;
                try {
                  await axiosClient.delete(`/groups/${id}/messages/${pId}/pin`);
                  setPinnedMessage(null);
                  dispatch(fetchGroupDetail(id));
                  showSuccess('Announcement unpinned');
                } catch {
                  showError('Failed to unpin announcement');
                }
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Feather name="x" size={16} color="#94a3b8" />
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* ── Messages ── */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        <FlatList
          ref={flatListRef}
          inverted
          data={reversedMessages}
          keyExtractor={(item, index) => item._id || (item as any).id || `gmsg-${index}-${item.createdAt || Date.now()}`}
          initialNumToRender={15}
          maxToRenderPerBatch={10}
          windowSize={11}
          removeClippedSubviews={Platform.OS === 'android'}
          renderItem={renderMessage}
          contentContainerStyle={s.messageList}
          ListEmptyComponent={
            <View style={s.empty}>
              <MaterialIcons name="chat-bubble-outline" size={40} color="#1e3a5f" />
              <Text style={s.emptyText}>No messages yet. Say hello!</Text>
            </View>
          }
        />

        {/* Typing indicator */}
        {typingUsers.length > 0 && (
          <Text style={s.typingIndicator}>
            {typingUsers.length === 1 ? 'Someone is typing…' : `${typingUsers.length} people are typing…`}
          </Text>
        )}

        {/* Reply preview bar */}
        {replyingTo && (
          <View style={s.replyBar}>
            <View style={s.replyBarContent}>
              <Text style={s.replyBarLabel}>
                Replying to {resolveSenderName(replyingTo.sender)}
              </Text>
              <Text style={s.replyBarText} numberOfLines={1}>{replyingTo.content}</Text>
            </View>
            <TouchableOpacity onPress={() => setReplyingTo(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Feather name="x" size={18} color="#94a3b8" />
            </TouchableOpacity>
          </View>
        )}

        {/* Emoji quick-pick */}
        {showEmojiPicker && (
          <View style={s.emojiTray}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {['😊', '😂', '❤️', '👍', '🔥', '😍', '😭', '🙏', '🎉', '💯', '🚀', '😎'].map((emoji, i) => (
                <TouchableOpacity
                  key={i}
                  style={s.emojiBtn}
                  onPress={() => setInputText(prev => prev + emoji)}
                >
                  <Text style={{ fontSize: 22 }}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* ── Input row ── */}
        {canSendMessages ? (
          <View style={s.inputRow}>
            <TouchableOpacity onPress={() => setShowGifPicker(true)} hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }} style={{ marginRight: 6 }}>
              <Text style={{ color: '#60a5fa', fontWeight: '800', fontSize: 12 }}>GIF</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShowEmojiPicker(v => !v)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={{ fontSize: 20 }}>😊</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleAttachMedia} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={{ marginHorizontal: 6 }}>
              <Feather name="paperclip" size={20} color="#94a3b8" />
            </TouchableOpacity>
            <TextInput
              ref={inputRef}
              style={s.input}
              placeholder="Message…"
              placeholderTextColor="#64748b"
              value={inputText}
              onChangeText={text => { setInputText(text); emitTyping(); }}
              multiline
              maxLength={2000}
            />
            <TouchableOpacity
              style={[s.sendBtn, (!inputText.trim() || sending) && s.sendBtnDisabled]}
              onPress={handleSend}
              disabled={!inputText.trim() || sending}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              {sending
                ? <ActivityIndicator size="small" color="#fff" />
                : <Ionicons name="send" size={18} color="#fff" />}
            </TouchableOpacity>
          </View>
        ) : (
          <View style={s.restrictedBar}>
            <Feather name={isChatMuted ? 'volume-x' : 'lock'} size={15} color={isChatMuted ? '#ef4444' : '#94a3b8'} />
            <Text style={[s.restrictedBarText, isChatMuted && { color: '#ef4444' }]}>
              {isChatMuted
                ? 'You are muted in this group'
                : whoCanSendMessages === 'owner'
                  ? 'Only the owner can send messages'
                  : 'Only admins can send messages'}
            </Text>
          </View>
        )}
      </KeyboardAvoidingView>

      {/* ── Group Message Action Menu (with RBAC Moderation & Pinning) ── */}
      <Modal
        visible={!!selectedMessage}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedMessage(null)}
      >
        <TouchableWithoutFeedback onPress={() => setSelectedMessage(null)}>
          <View style={s.actionOverlay}>
            <TouchableWithoutFeedback>
              <View style={s.actionMenu}>
                <View style={s.actionReactionsRow}>
                  <Text style={s.actionReactionsTitle}>Quick Reactions</Text>
                  <View style={s.actionReactionsList}>
                    {['❤️', '👍', '😂', '😮', '😢', '🙏'].map((emoji, index) => (
                      <TouchableOpacity
                        key={index}
                        style={{ padding: 4 }}
                        onPress={() => handleMessageAction(`react:${emoji}`)}
                      >
                        <Text style={{ fontSize: 24 }}>{emoji}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                <View style={{ paddingVertical: 8 }}>
                  <TouchableOpacity style={s.actionMenuItem} onPress={() => handleMessageAction('reply')}>
                    <MaterialIcons name="reply" size={20} color="#e2e8f0" />
                    <Text style={s.actionMenuText}>Reply</Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={s.actionMenuItem} onPress={() => handleMessageAction('copy')}>
                    <MaterialIcons name="content-copy" size={20} color="#e2e8f0" />
                    <Text style={s.actionMenuText}>Copy</Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={s.actionMenuItem} onPress={() => handleMessageAction('forward')}>
                    <MaterialIcons name="arrow-forward" size={20} color="#e2e8f0" />
                    <Text style={s.actionMenuText}>Forward</Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={s.actionMenuItem} onPress={() => handleMessageAction('star')}>
                    <MaterialIcons name="star-outline" size={20} color="#eab308" />
                    <Text style={s.actionMenuText}>Star Message</Text>
                  </TouchableOpacity>

                  {canModerateMessages && selectedMessage && (() => {
                    const isPinned = Boolean(
                      pinnedMessage &&
                      String(pinnedMessage._id || pinnedMessage.id) === String(selectedMessage._id || selectedMessage.id)
                    );
                    return (
                      <TouchableOpacity
                        style={s.actionMenuItem}
                        onPress={() => handleMessageAction(isPinned ? 'unpin' : 'pin')}
                      >
                        <MaterialIcons name="push-pin" size={20} color="#f59e0b" />
                        <Text style={[s.actionMenuText, { color: '#f59e0b' }]}>
                          {isPinned ? 'Unpin Announcement' : 'Pin Announcement'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })()}

                  <TouchableOpacity style={s.actionMenuItem} onPress={() => handleMessageAction('delete_me')}>
                    <MaterialIcons name="delete-outline" size={20} color="#e2e8f0" />
                    <Text style={s.actionMenuText}>Delete for me</Text>
                  </TouchableOpacity>

                  {((selectedMessage?.sender?._id ?? selectedMessage?.senderId) === currentUser?._id || canModerateMessages) && (
                    <TouchableOpacity style={s.actionMenuItem} onPress={() => handleMessageAction('delete_everyone')}>
                      <MaterialIcons name="delete-forever" size={20} color="#ef4444" />
                      <Text style={[s.actionMenuText, { color: '#ef4444' }]}>Delete for everyone</Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity style={s.actionMenuItem} onPress={() => handleMessageAction('clear_chat')}>
                    <MaterialIcons name="cleaning-services" size={20} color="#f97316" />
                    <Text style={[s.actionMenuText, { color: '#f97316' }]}>Clear Chat</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      <GIFPickerModal
        visible={showGifPicker}
        onClose={() => setShowGifPicker(false)}
        onSelect={(gifUrl) => {
          setShowGifPicker(false);
          dispatch(sendGroupMessage({ groupId: id, content: 'Sent a GIF', fileUrl: gifUrl, type: 'image' }));
        }}
      />
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },

  // Header
  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 12, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)',
    gap: 10,
  },
  headerInfo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerAvatar: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(13,89,242,0.2)',
    alignItems: 'center', justifyContent: 'center',
  },
  headerAvatarText: { color: '#0d59f2', fontWeight: '700', fontSize: 14 },
  headerName: { color: '#f1f5f9', fontWeight: '600', fontSize: 15 },
  headerMeta: { color: '#64748b', fontSize: 11 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headerBtn: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center', justifyContent: 'center',
  },

  // Messages
  messageList: { paddingHorizontal: 12, paddingVertical: 16, flexGrow: 1 },
  msgRow: { flexDirection: 'row', marginBottom: 12, alignItems: 'flex-end' },
  msgRowMe: { flexDirection: 'row-reverse' },
  msgAvatar: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: 'rgba(99,102,241,0.2)',
    alignItems: 'center', justifyContent: 'center',
    marginRight: 6, marginBottom: 2,
  },
  msgAvatarText: { color: '#818cf8', fontWeight: '700', fontSize: 11 },

  // Reply quote inside bubble
  replyQuote: {
    borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6,
    marginBottom: 4, borderLeftWidth: 3,
  },
  replyQuoteMe: { backgroundColor: 'rgba(0,0,0,0.2)', borderLeftColor: 'rgba(255,255,255,0.5)' },
  replyQuoteThem: { backgroundColor: 'rgba(0,0,0,0.15)', borderLeftColor: '#818cf8' },
  replyQuoteAuthor: { color: '#818cf8', fontSize: 11, fontWeight: '700', marginBottom: 1 },
  replyQuoteText: { color: 'rgba(255,255,255,0.6)', fontSize: 12 },

  // Bubble
  bubble: { borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
  bubbleMe: { backgroundColor: '#0d59f2', borderBottomRightRadius: 4 },
  bubbleThem: { backgroundColor: 'rgba(15,23,42,0.9)', borderBottomLeftRadius: 4 },
  senderName: { color: '#818cf8', fontSize: 11, fontWeight: '600', marginBottom: 2 },
  msgImage: { width: 220, height: 160, borderRadius: 12, marginBottom: 6, resizeMode: 'cover' as const },
  msgText: { color: '#f1f5f9', fontSize: 14, lineHeight: 20 },
  msgFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 2 },
  msgTime: { color: 'rgba(255,255,255,0.4)', fontSize: 10 },

  // Reactions
  reactionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  reactionsRowMe: { justifyContent: 'flex-end' },
  reactionChip: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2,
  },
  reactionEmoji: { fontSize: 13 },

  // Typing
  typingIndicator: {
    color: '#64748b', fontSize: 12, paddingHorizontal: 16, paddingVertical: 4,
    fontStyle: 'italic',
  },

  // Reply bar
  replyBar: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 10,
    backgroundColor: 'rgba(13,89,242,0.08)',
    borderTopWidth: 1, borderTopColor: 'rgba(13,89,242,0.2)',
    gap: 10,
  },
  replyBarContent: { flex: 1, borderLeftWidth: 3, borderLeftColor: '#0d59f2', paddingLeft: 10 },
  replyBarLabel: { color: '#0d59f2', fontSize: 12, fontWeight: '700', marginBottom: 2 },
  replyBarText: { color: '#94a3b8', fontSize: 13 },

  // Emoji tray
  emojiTray: {
    backgroundColor: '#0f172a', paddingHorizontal: 12, paddingVertical: 10,
    borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)',
  },
  emojiBtn: {
    padding: 6, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 10,
  },

  // Input
  inputRow: {
    flexDirection: 'row', alignItems: 'flex-end',
    paddingHorizontal: 12, paddingVertical: 10,
    borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)',
    gap: 10,
  },
  input: {
    flex: 1, backgroundColor: 'rgba(255,255,255,0.06)', color: '#f1f5f9',
    borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10,
    fontSize: 14, maxHeight: 120,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
  },
  sendBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#0d59f2', alignItems: 'center', justifyContent: 'center',
  },
  sendBtnDisabled: { backgroundColor: 'rgba(13,89,242,0.3)' },

  // Empty
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 80, gap: 12 },
  emptyText: { color: '#64748b', fontSize: 14 },

  restrictedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(15,23,42,0.85)',
  },
  restrictedBarText: {
    color: '#94a3b8',
    fontSize: 13,
    fontWeight: '600',
  },
  pinnedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(245,158,11,0.28)',
  },
  pinnedBannerLabel: {
    color: '#f59e0b',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  pinnedBannerText: {
    color: '#f1f5f9',
    fontSize: 13,
    marginTop: 1,
  },
  actionOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionMenu: {
    width: 280,
    backgroundColor: 'rgba(15, 21, 36, 0.96)',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  actionReactionsRow: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,255,255,0.02)',
  },
  actionReactionsTitle: {
    color: '#f8fafc',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 12,
  },
  actionReactionsList: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  actionMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 20,
    gap: 16,
  },
  actionMenuText: {
    color: '#f8fafc',
    fontSize: 15,
    fontWeight: '500',
  },
});
