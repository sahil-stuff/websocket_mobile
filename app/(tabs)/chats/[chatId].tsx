import React, { useState, useRef, useCallback } from 'react';
import { View, Text, FlatList, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, Image, Alert, StyleSheet, ActivityIndicator, ScrollView, StatusBar, Linking, Modal } from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { useSelector, useDispatch } from 'react-redux';
import { RootState } from '../../../src/store';
import { fetchMessages, fetchConversations, sendMessage, retrySendMessage, messageDeleted, messageStarToggled, reactionUpdated, messageReceived, userTyping, clearChatMessages, setActiveChatId, markChatRead } from '../../../src/features/chat/chatSlice';
import { deleteLocalChatAtomic } from '../../../src/core/storage/database';
import { isMessageStarredByUser } from '../../../src/utils/messageHelpers';
import { sendGroupMessage } from '../../../src/features/groups/groupSlice';
import MessageActionMenu from '../../../src/components/chat/MessageActionMenu';
import ChatProfilePanel from '../../../src/components/chat/ChatProfilePanel';
import { MediaLightboxModal, LightboxMediaItem } from '../../../src/components/ui/MediaLightboxModal';
import GIFPickerModal from '../../../src/components/stories/GIFPickerModal';
import { Video, ResizeMode } from 'expo-av';
import { SOCKET_SERVER_URL, ENDPOINTS } from '../../../src/core/api/endpoints';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { socketClient } from '../../../src/core/socket/socketClient';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { getMediaUrl } from '../../../src/utils/mediaUtils';
import { useTheme } from '../../../src/hooks/useTheme';
import { useToast } from '../../../src/context/ToastContext';
import { uploadMedia } from '../../../src/core/api/uploadMedia';
import { useUserProfileNavigation } from '../../../src/hooks/useUserProfileNavigation';
import { ASTRA_APP } from '../../../src/theme/astraAppTokens';

const isValidObjectId = (id: any): boolean =>
  typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id);

const isUserParticipant = (chat: any, myUserId?: string): boolean => {
  if (!chat || typeof chat !== 'object') return false;
  if (!myUserId || typeof myUserId !== 'string' || !myUserId.trim()) return false;
  
  const list = chat.participants ?? chat.members;
  if (!Array.isArray(list) || list.length === 0) return false;
  
  const normalizedMyId = myUserId.trim();
  return list.some((p: any) => {
    if (!p) return false;
    const pId = typeof p === 'string' 
      ? p 
      : (p?._id || p?.id || p?.userId || p?.user?._id || p?.user?.id);
    return typeof pId === 'string' && pId.trim() === normalizedMyId;
  });
};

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
    return <MaterialIcons name="done-all" size={14} color="#38bdf8" />;
  }
  if (status === 'delivered' || status === 'recipient_persisted') {
    return <MaterialIcons name="done-all" size={14} color="rgba(255,255,255,0.7)" />;
  }
  // Default for sent / server_accepted
  return <MaterialIcons name="done" size={14} color="rgba(255,255,255,0.7)" />;
};

export default function DirectChatWindowScreen() {
  const { 
    chatId, 
    recipientId: paramsRecipientId,
    recipientName: paramsRecipientName,
    recipientAvatar: paramsRecipientAvatar,
    name: paramsName,
    participantName: paramsParticipantName,
    handle: paramsHandle
  } = useLocalSearchParams<{ 
    chatId: string; 
    recipientId?: string;
    recipientName?: string;
    recipientAvatar?: string;
    name?: string;
    participantName?: string;
    handle?: string;
  }>();
  const router = useRouter();
  const dispatch = useDispatch<any>();
  const { isDark, colors } = useTheme();
  const { showSuccess, showError, showInfo } = useToast();
  const { navigateToProfile } = useUserProfileNavigation();
  const inputRef = React.useRef<any>(null);
  const [inputContent, setInputContent] = useState('');
  const [selectedMessage, setSelectedMessage] = useState<any>(null);
  const [replyingToMessage, setReplyingToMessage] = useState<any>(null);
  const [forwardingMessage, setForwardingMessage] = useState<any>(null);
  const [isProfilePanelVisible, setProfilePanelVisible] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [fetchedChat, setFetchedChat] = useState<any>(null);
  const [isVerified, setIsVerified] = useState(false);
  const [isVerifying, setIsVerifying] = useState(true);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [failedMediaIds, setFailedMediaIds] = useState<Record<string, boolean>>({});
  const [pendingAttachment, setPendingAttachment] = useState<{ uri: string; type: 'image' | 'video'; caption: string } | null>(null);
  const [lightboxMedia, setLightboxMedia] = useState<LightboxMediaItem | null>(null);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const flatListRef = useRef<FlatList>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isSocketConnected, setIsSocketConnected] = useState(socketClient.isConnected());
  const [, setStatusTick] = useState(0);

  React.useEffect(() => {
    const checkConnection = () => {
      setIsSocketConnected(socketClient.isConnected());
      setStatusTick(t => t + 1);
    };
    checkConnection();
    const interval = setInterval(checkConnection, 3000);
    return () => clearInterval(interval);
  }, []);

  const handleRetryMessage = useCallback((item: any) => {
    const id = item.clientMessageId || item._id || item.id;
    if (id) {
      item.createdAt = new Date().toISOString();
      dispatch(retrySendMessage(id));
      showInfo('Retrying message delivery...');
    }
  }, [dispatch, showInfo]);

  const handleJumpToMessage = (targetId: string) => {
    if (!targetId || !reversedMessages.length) return;
    const idx = reversedMessages.findIndex(m => m._id === targetId || (m as any).id === targetId);
    if (idx !== -1 && flatListRef.current) {
      try {
        flatListRef.current.scrollToIndex({ index: idx, animated: true, viewPosition: 0.5 });
      } catch (e) {
        console.warn('Scroll to index failed:', e);
      }
    }
  };
  const { messagesByChat, conversations, typingStatus } = useSelector((state: RootState) => state.chat);
  const currentUser = useSelector((state: RootState) => state.auth.user);
  const { onlineUsers = {} } = useSelector((state: RootState) => state.presence as any);
  
  const currentChat = conversations.find((c: any) => c._id === chatId) || fetchedChat;
  const myId = currentUser?._id || currentUser?.id;

  React.useEffect(() => {
    if (currentChat) {
      setIsMuted(Boolean(
        currentChat.isMuted ||
        currentChat.muted ||
        (Array.isArray(currentChat.mutedBy) && myId && currentChat.mutedBy.includes(myId))
      ));
    }
  }, [currentChat?._id, currentChat?.isMuted, currentChat?.muted, myId]);
  // @ts-ignore
  const otherUser = currentChat?.participants?.find((p: any) => {
    const pId = typeof p === 'string' ? p : (p?._id || p?.id);
    return pId && pId !== myId;
  }) || currentChat?.participants?.[0] || {};
  const fallbackName = paramsRecipientName || paramsName || paramsParticipantName || (paramsHandle ? `@${paramsHandle.replace(/^@+/, '')}` : '');
  const otherUserName = otherUser?.name || otherUser?.displayName || otherUser?.username || (otherUser?.handle ? `@${otherUser.handle.replace(/^@+/, '')}` : '');
  const chatName = currentChat?.isGroup ? (currentChat.name || 'Group') : (otherUserName || fallbackName || 'User');
  const initials = chatName && chatName !== 'User' ? chatName.substring(0, 2).toUpperCase() : (fallbackName && fallbackName !== 'User' ? fallbackName.substring(0, 2).toUpperCase() : 'U');
  const avatarUrl = (!currentChat?.isGroup && (otherUser?.avatar || paramsRecipientAvatar)) || currentChat?.avatar;
  const otherPresence = onlineUsers[otherUser?._id];
  const isOnline = otherPresence !== undefined ? otherPresence === 'online' : Boolean(otherUser?.isOnline);
  const isBlocked = currentUser?.blockedUsers?.includes(otherUser?._id) || false;

  const getRecipientUserId = (): string => {
    const myId = currentUser?._id || currentUser?.id;
    if (paramsRecipientId && paramsRecipientId !== myId) return paramsRecipientId;

    if (currentChat?.participants && Array.isArray(currentChat.participants)) {
      for (const p of currentChat.participants) {
        const pId = typeof p === 'string' ? p : (p?._id || p?.id || p?.user?._id || p?.user?.id);
        if (pId && pId !== myId) {
          return pId;
        }
      }
    }
    if (otherUser?._id && otherUser._id !== myId) return otherUser._id;
    if (otherUser?.id && otherUser.id !== myId) return otherUser.id;

    // Fallback: search recent messages in this chat for recipient user ID
    const chatMsgs = messagesByChat[chatId as string] || [];
    for (const msg of chatMsgs) {
      const senderRaw = (msg as any).sender;
      const senderId = typeof senderRaw === 'string' ? senderRaw : (senderRaw?._id || senderRaw?.id);
      if (senderId && senderId !== myId) {
        return senderId;
      }
    }
    return '';
  };

  const getFullAvatarUrl = (path: string) => {
    return getMediaUrl(path);
  };

  const messages = messagesByChat[chatId as string] || [];
  const reversedMessages = [...messages].reverse();

  useFocusEffect(
    useCallback(() => {
      if (isValidObjectId(chatId)) {
        dispatch(setActiveChatId(chatId as string));
        dispatch(markChatRead(chatId as string));
      }
      return () => {
        dispatch(setActiveChatId(null));
      };
    }, [chatId, dispatch])
  );

  const formatDateBadge = (dateString: string) => {
    if (!dateString) return '';
    const d = new Date(dateString);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    
    const diffTime = today.getTime() - d.getTime();
    const diffDays = diffTime / (1000 * 60 * 60 * 24); 
    
    if (diffDays < 7) {
      return d.toLocaleDateString(undefined, { weekday: 'long' });
    }
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  };

  // 1. Strict ObjectId validation & authoritative participant verification
  React.useEffect(() => {
    let isCancelled = false;

    // Strict ObjectId format validation: reject empty, non-hex, or route slugs (e.g., 'index')
    if (!isValidObjectId(chatId)) {
      setIsVerifying(false);
      setIsVerified(false);
      router.replace('/(tabs)/chats' as any);
      return;
    }

    const myUserId = currentUser?._id || currentUser?.id;
    if (!myUserId) {
      // Fail-closed if authenticated user ID is unavailable
      setIsVerifying(false);
      setIsVerified(false);
      router.replace('/(tabs)/chats' as any);
      return;
    }

    const existing = conversations.find((c: any) => c._id === chatId);
    if (existing && isUserParticipant(existing, myUserId)) {
      if (!isCancelled) {
        setIsVerified(true);
        setIsVerifying(false);
      }
      return;
    }

    if (fetchedChat && fetchedChat._id === chatId && isUserParticipant(fetchedChat, myUserId)) {
      if (!isCancelled) {
        setIsVerified(true);
        setIsVerifying(false);
      }
      return;
    }

    setIsVerifying(true);
    setIsVerified(false);

    // Unvalidated or freshly initiated chat: authoritative backend confirmation
    axiosClient.get(`/chats/${chatId}`)
      .then(res => {
        if (isCancelled) return;
        const c = res.data?.data?.chat || res.data?.chat || res.data?.data;
        if (c && isValidObjectId(c._id) && isUserParticipant(c, myUserId)) {
          setFetchedChat(c);
          dispatch(fetchConversations());
          setIsVerified(true);
          setIsVerifying(false);
        } else {
          setIsVerified(false);
          setIsVerifying(false);
          showError('Conversation not found or access denied');
          router.replace('/(tabs)/chats' as any);
        }
      })
      .catch(err => {
        if (isCancelled) return;
        setIsVerified(false);
        setIsVerifying(false);
        const msg = err?.response?.data?.message || 'Conversation not found or access denied';
        showError(msg);
        router.replace('/(tabs)/chats' as any);
      });

    return () => {
      isCancelled = true;
    };
  }, [chatId, currentUser?._id, currentUser?.id]);

  // 2. Socket Room & Message Hydration: ONLY active after verification succeeds
  React.useEffect(() => {
    if (!isVerified || !isValidObjectId(chatId)) {
      return;
    }

    const myUserId = currentUser?._id || currentUser?.id;

    // Fetch messages for the verified conversation
    dispatch(fetchMessages(chatId as string));

    const unsubSocket = socketClient.onSocketChange((socket) => {
      if (!socket) return;

      const joinRoom = () => {
        socket.emit('chat:join', chatId);
      };

      if (socket.connected) {
        joinRoom();
      }
      socket.on('connect', joinRoom);

      const onNewMessage = (data: any) => {
        const msg = data.message ?? data;
        const msgChatId = data.chatId ?? msg.chat;
        if (msgChatId === chatId || !msgChatId) {
          if (msg._id && msg.sender?._id !== myUserId) {
            socket.emit('message:read', { messageId: msg._id, chatId });
          }
        }
      };

      const onTyping = (data: { chatId: string; isTyping: boolean; userId: string; userName?: string }) => {
        if (data.chatId === chatId && data.userId !== myUserId) {
          dispatch(userTyping({ chatId: chatId as string, isTyping: data.isTyping, userName: data.userName }));
        }
      };

      socket.on('chat:message', onNewMessage);
      socket.on('chat:typing', onTyping);

      return () => {
        socket.off('connect', joinRoom);
        socket.emit('chat:leave', chatId);
        socket.off('chat:message', onNewMessage);
        socket.off('chat:typing', onTyping);
      };
    });

    return () => {
      unsubSocket();
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, [chatId, isVerified, currentUser?._id, currentUser?.id, dispatch]);

  const emitTyping = useCallback((isTyping: boolean) => {
    if (!isVerified || !isValidObjectId(chatId)) return;
    socketClient.getSocket()?.emit('chat:typing', { chatId, isTyping });
  }, [chatId, isVerified]);

  const handleInputChange = (text: string) => {
    if (!isVerified) return;
    setInputContent(text);
    emitTyping(true);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => emitTyping(false), 1500);
  };

  const handleSendMessage = () => {
    if (!isVerified || !inputContent.trim() || !isValidObjectId(chatId)) return;

    const activeChat = conversations.find((c: any) => c._id === chatId) || fetchedChat;
    const myUserId = currentUser?._id || currentUser?.id;
    if (!activeChat || !isUserParticipant(activeChat, myUserId)) {
      showError('Cannot send message to an unverified conversation');
      return;
    }

    emitTyping(false);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    
    const isGroup = activeChat?.isGroup || activeChat?.type === 'group' || activeChat?.type === 'community';
    if (isGroup) {
      dispatch(sendGroupMessage({ 
        groupId: chatId as string, 
        content: inputContent.trim() 
      }));
    } else {
      dispatch(sendMessage({ 
        chatId: chatId as string, 
        content: inputContent.trim(),
        replyTo: replyingToMessage?._id 
      }));
    }
    setInputContent('');
    setReplyingToMessage(null);
  };

  const handleAttachMedia = async () => {
    if (!isVerified || !isValidObjectId(chatId)) {
      showError('Cannot attach media to an unverified conversation');
      return;
    }

    const activeChat = conversations.find((c: any) => c._id === chatId) || fetchedChat;
    const myUserId = currentUser?._id || currentUser?.id;
    if (!activeChat || !isUserParticipant(activeChat, myUserId)) {
      showError('Cannot attach media to an unverified conversation');
      return;
    }

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.All,
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const mediaType = asset.type === 'video' ? 'video' : 'image';
        setPendingAttachment({ uri: asset.uri, type: mediaType, caption: '' });
      }
    } catch (error) {
      showError('There was an error picking your media.');
      console.error(error);
    }
  };

  const handleConfirmSendAttachment = async () => {
    if (!pendingAttachment) return;
    const { uri, type, caption } = pendingAttachment;
    setPendingAttachment(null);
    setIsUploading(true);
    try {
      const response = await uploadMedia(uri);
      const fileUrl = response?.data?.url || response?.fileUrl || response?.url || response?.filePath || (typeof response === 'string' ? response : '');
      dispatch(sendMessage({
        chatId: chatId as string,
        content: caption.trim() || (type === 'video' ? 'Sent a video' : 'Sent an image'),
        fileUrl,
        type,
      }));
    } catch (error) {
      showError('There was an error uploading your attachment.');
      console.error(error);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: ASTRA_APP.canvas }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar barStyle="light-content" />
      {/* Sleek Glass Nav Header matching mobile-preview.html */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: Platform.OS === 'android' ? Math.max(StatusBar.currentHeight || 0, 36) + 12 : 48,
          paddingBottom: 14,
          paddingHorizontal: 16,
          backgroundColor: ASTRA_APP.surface,
          borderBottomWidth: 1,
          borderBottomColor: ASTRA_APP.border,
        }}
      >
        <TouchableOpacity
          onPress={() => router.back()}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            paddingVertical: 6,
            paddingHorizontal: 10,
            borderRadius: 12,
            backgroundColor: ASTRA_APP.surfaceRaised,
            borderWidth: 1,
            borderColor: ASTRA_APP.border,
          }}
        >
          <Text style={{ color: ASTRA_APP.brandText, fontSize: 13, fontWeight: 'bold' }}>← Back</Text>
        </TouchableOpacity>

        {/* User Info Pill */}
        <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} onPress={() => setProfilePanelVisible(true)}>
          <View style={{ position: 'relative' }}>
            {avatarUrl && !avatarLoadError ? (
              <Image 
                source={{ uri: getFullAvatarUrl(avatarUrl) }} 
                style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'transparent', overflow: 'hidden' }} 
                resizeMode="cover"
                onError={() => setAvatarLoadError(true)}
              />
            ) : (
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: '#3b82f6',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>{initials}</Text>
              </View>
            )}
            {isOnline && !currentChat?.isGroup && (
              <View
                style={{
                  position: 'absolute',
                  bottom: 0,
                  right: 0,
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: '#22c55e',
                  borderWidth: 2,
                  borderColor: colors.headerBg,
                }}
              />
            )}
          </View>
          <View>
            <Text style={{ color: ASTRA_APP.textPrimary, fontWeight: 'bold', fontSize: 15 }}>
              {chatName}
            </Text>
            {isOnline && !currentChat?.isGroup && (
              <Text style={{ color: '#22c55e', fontSize: 10 }}>● Online</Text>
            )}
          </View>
        </TouchableOpacity>

        {/* Call & Info Action Shortcuts */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity
            onPress={() => {
              const targetId = getRecipientUserId();
              if (!targetId) {
                showError('Could not resolve recipient user ID.');
                return;
              }
              router.push(`/call/${chatId}?type=audio&mode=initiate&recipientId=${targetId}&chatName=${encodeURIComponent(chatName)}&avatarUrl=${encodeURIComponent(otherUser?.avatar || '')}` as any);
            }}
            style={{ padding: 8 }}
          >
            <MaterialIcons name="local-phone" size={24} color={ASTRA_APP.brandText} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              const targetId = getRecipientUserId();
              if (!targetId) {
                showError('Could not resolve recipient user ID.');
                return;
              }
              router.push(`/call/${chatId}?type=video&mode=initiate&recipientId=${targetId}&chatName=${encodeURIComponent(chatName)}&avatarUrl=${encodeURIComponent(otherUser?.avatar || '')}` as any);
            }}
            style={{ padding: 8 }}
          >
            <MaterialIcons name="videocam" size={26} color={ASTRA_APP.brandText} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setShowOptionsMenu(true)}
            style={{
              width: 36, height: 36, borderRadius: 18,
              backgroundColor: ASTRA_APP.surfaceRaised, borderWidth: 1, borderColor: ASTRA_APP.border,
              alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Text style={{ color: ASTRA_APP.textPrimary, fontSize: 16 }}>⋮</Text>
          </TouchableOpacity>
        </View>
      </View>

      {showSearchBar && (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8, backgroundColor: ASTRA_APP.surface, borderBottomWidth: 1, borderBottomColor: ASTRA_APP.border, gap: 8 }}>
          <MaterialIcons name="search" size={18} color={ASTRA_APP.textMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search in conversation..."
            placeholderTextColor={ASTRA_APP.textMuted}
            style={{ flex: 1, color: ASTRA_APP.textPrimary, fontSize: 14 }}
          />
          <TouchableOpacity onPress={() => { setShowSearchBar(false); setSearchQuery(''); }}>
            <MaterialIcons name="close" size={18} color={ASTRA_APP.textMuted} />
          </TouchableOpacity>
        </View>
      )}

      {/* Real-time Connection Status Banner */}
      {!isSocketConnected && (
        <View style={{ backgroundColor: '#dc2626', paddingVertical: 4, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <MaterialIcons name="cloud-off" size={13} color="#ffffff" />
          <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: 'bold' }}>
            Connecting to server... (offline mode)
          </Text>
        </View>
      )}

      {/* Messages List or Verifying or Blocked State */}
      {isVerifying ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: ASTRA_APP.canvas }}>
          <ActivityIndicator size="large" color="#3b82f6" />
        </View>
      ) : isBlocked ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#090d16' }}>
          <View style={{ 
            backgroundColor: '#1e293b', 
            padding: 30, 
            borderRadius: 24, 
            alignItems: 'center',
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.3,
            shadowRadius: 8,
            elevation: 5,
            width: '85%'
          }}>
            <View style={{ 
              width: 64, height: 64, borderRadius: 32, 
              backgroundColor: 'rgba(239, 68, 68, 0.1)', 
              justifyContent: 'center', alignItems: 'center',
              marginBottom: 16
            }}>
              <MaterialIcons name="block" size={32} color="#ef4444" />
            </View>
            <Text style={{ color: '#fff', fontSize: 20, fontWeight: 'bold', marginBottom: 12 }}>User Blocked</Text>
            <Text style={{ color: '#94a3b8', fontSize: 14, textAlign: 'center', lineHeight: 22 }}>
              Messages are hidden. Unblock this user from their profile to view the conversation and send messages.
            </Text>
          </View>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          inverted
          data={searchQuery.trim() ? reversedMessages.filter((m: any) => String(m?.content || '').toLowerCase().includes(searchQuery.trim().toLowerCase())) : reversedMessages}
          onScrollToIndexFailed={(info) => {
            setTimeout(() => {
              flatListRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: true });
            }, 100);
          }}
          keyExtractor={(item, index) => item._id || (item as any).id || `msg-${index}-${item.createdAt || Date.now()}`}
          initialNumToRender={15}
          maxToRenderPerBatch={10}
          windowSize={11}
          keyboardShouldPersistTaps="handled"
          removeClippedSubviews={Platform.OS === 'android'}
          contentContainerStyle={{ padding: 16, gap: 14 }}
          renderItem={({ item, index }: { item: any; index: number }) => {
            const sender = item?.sender;
            const senderId = (sender as any)?._id ?? sender;
            const isMe = senderId === 'me' || senderId === currentUser?._id;

            const currentDate = new Date(item.createdAt).toDateString();
            const nextItem = reversedMessages[index + 1];
            const showDateBadge = !nextItem || new Date(nextItem.createdAt).toDateString() !== currentDate;

            let messageBubble;

            // ── Detect call message type ──────────────────────────────
            const meta = (item as any).metadata;
            const isCallMessage = item.type === 'call' || meta?.callId ||
              /call/i.test(item.content ?? '');

            // Prefer metadata.status; fall back to content string matching
            const callStatus = meta?.status ||
              ((item.content ?? '').toLowerCase().includes('missed') ? 'missed'
                : (item.content ?? '').toLowerCase().includes('declined') ? 'declined'
                : (item.content ?? '').toLowerCase().match(/\(\d/) ? 'completed'
                : null);

            const callType: 'voice' | 'video' =
              meta?.callType === 'video' ||
              (item.content ?? '').toLowerCase().includes('video')
                ? 'video' : 'voice';

            if (isCallMessage && callStatus) {
              // ── Style map per status ──────────────────────────────
              const callStyles: Record<string, {
                bg: string; border: string; iconColor: string;
                textColor: string; icon: string; label: string;
              }> = {
                missed: {
                  bg: 'rgba(239,68,68,0.12)', border: '#ef4444',
                  iconColor: '#ef4444', textColor: '#ef4444',
                  icon: 'phone-missed', label: `Missed ${callType} call`,
                },
                declined: {
                  bg: 'rgba(245,158,11,0.12)', border: '#f59e0b',
                  iconColor: '#f59e0b', textColor: '#f59e0b',
                  icon: 'call-end', label: `${callType === 'video' ? 'Video' : 'Voice'} call declined`,
                },
                completed: {
                  bg: 'rgba(34,197,94,0.12)', border: '#22c55e',
                  iconColor: '#22c55e', textColor: '#22c55e',
                  icon: callType === 'video' ? 'videocam' : 'call',
                  label: item.content || `${callType === 'video' ? 'Video' : 'Voice'} call`,
                },
              };
              const s = callStyles[callStatus] || callStyles.missed;

              messageBubble = (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onLongPress={() => setSelectedMessage(item)}
                  delayLongPress={200}
                  style={{
                    alignSelf: isMe ? 'flex-end' : 'flex-start',
                    backgroundColor: s.bg,
                    paddingHorizontal: 14, paddingVertical: 10,
                    borderRadius: 18,
                    borderWidth: 1.5, borderColor: s.border,
                    maxWidth: '80%',
                    minWidth: 180,
                    gap: 6,
                  }}
                >
                  {/* Icon + label row */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{
                      width: 32, height: 32, borderRadius: 16,
                      backgroundColor: s.border + '22',
                      justifyContent: 'center', alignItems: 'center',
                    }}>
                      <MaterialIcons name={s.icon as any} size={18} color={s.iconColor} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: s.textColor, fontSize: 14, fontWeight: '600' }}>
                        {s.label}
                      </Text>
                      {callStatus === 'completed' && meta?.duration ? (
                        <Text style={{ color: s.iconColor + 'bb', fontSize: 11, marginTop: 1 }}>
                          Duration: {meta.duration >= 60
                            ? `${Math.floor(meta.duration / 60)}m ${meta.duration % 60}s`
                            : `${meta.duration}s`}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  {/* Time + read receipt */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
                    <Text style={{ color: '#94a3b8', fontSize: 11 }}>
                      {item.createdAt
                        ? new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : 'Now'}
                    </Text>
                    {isMe && renderMessageStatusIcon(item, handleRetryMessage)}
                  </View>
                </TouchableOpacity>
              );
            } else {
              messageBubble = (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onLongPress={() => setSelectedMessage(item)}
                  delayLongPress={200}
                  style={{
                    alignSelf: isMe ? 'flex-end' : 'flex-start',
                    backgroundColor: isMe ? ASTRA_APP.brand : ASTRA_APP.surfaceRaised,
                    borderWidth: 1,
                    borderColor: isMe ? ASTRA_APP.borderStrong : ASTRA_APP.border,
                    paddingHorizontal: 16, paddingVertical: 12,
                    borderRadius: 20,
                    borderBottomRightRadius: isMe ? 4 : 20,
                    borderBottomLeftRadius: !isMe ? 4 : 20,
                    maxWidth: '82%',
                    minWidth: 120,
                    elevation: 2,
                  }}
                >
                  {item.replyTo && (
                    <TouchableOpacity 
                      style={{
                        backgroundColor: 'rgba(0,0,0,0.15)', padding: 8, borderRadius: 8, marginBottom: 8,
                        borderLeftWidth: 3, borderLeftColor: '#f8fafc'
                      }}
                      onPress={() => handleJumpToMessage(typeof item.replyTo === 'object' ? (item.replyTo._id || item.replyTo.id) : item.replyTo)}
                    >
                      <TouchableOpacity
                        onPress={(e) => {
                          e.stopPropagation();
                          const senderTarget = typeof item.replyTo.sender === 'object' && item.replyTo.sender !== null
                            ? item.replyTo.sender
                            : (item.replyTo.sender === currentUser?._id ? currentUser : otherUser);
                          navigateToProfile(senderTarget);
                        }}
                        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                      >
                        <Text style={{ color: '#93c5fd', fontSize: 11, fontWeight: 'bold', marginBottom: 2 }}>
                          {item.replyTo.sender === currentUser?._id ? 'You' : otherUser?.name || 'User'}
                        </Text>
                      </TouchableOpacity>
                      <Text style={{ color: '#cbd5e1', fontSize: 12 }} numberOfLines={1}>
                        {item.replyTo.content || 'Quoted Message'}
                      </Text>
                    </TouchableOpacity>
                  )}
                  {(() => {
                    const rawMedia = item.fileUrl || item.mediaUrl || item.local_media_uri || (item.attachments && item.attachments[0]?.url) || (item.type === 'image' && item.content?.startsWith('http') ? item.content : '');
                    if (!rawMedia) return null;
                    const msgId = item._id || (item as any).id || `${item.createdAt}`;
                    if (failedMediaIds[msgId]) {
                      return (
                        <View style={{ width: 220, height: 120, borderRadius: 12, backgroundColor: isMe ? 'rgba(0,0,0,0.2)' : '#1e293b', justifyContent: 'center', alignItems: 'center', marginBottom: 6, borderWidth: 1, borderColor: isMe ? 'rgba(255,255,255,0.15)' : '#334155' }}>
                          <MaterialIcons name="broken-image" size={32} color={isMe ? '#e0e7ff' : '#94a3b8'} />
                          <Text style={{ color: isMe ? '#e0e7ff' : '#94a3b8', fontSize: 12, marginTop: 4 }}>Image unavailable</Text>
                        </View>
                      );
                    }
                    return (
                      <TouchableOpacity
                        activeOpacity={0.9}
                        onPress={() => setLightboxMedia({ url: getMediaUrl(rawMedia), type: item.type === 'video' ? 'video' : 'image', authorName: isMe ? 'You' : chatName })}
                      >
                        <Image
                          source={{ uri: getMediaUrl(rawMedia) }}
                          style={{ width: 220, height: 160, borderRadius: 12, marginBottom: 6, backgroundColor: isMe ? 'rgba(0,0,0,0.15)' : '#1e293b' }}
                          resizeMode="cover"
                          onError={() => setFailedMediaIds(prev => ({ ...prev, [msgId]: true }))}
                        />
                      </TouchableOpacity>
                    );
                  })()}
                  {(() => {
                    const text = String(item.content || '');
                    const clickableEnabled = currentUser?.privacySettings?.clickableLinks !== false;
                    if (!clickableEnabled || !/https?:\/\/[^\s]+/i.test(text)) {
                      return <Text style={{ color: ASTRA_APP.textPrimary, fontSize: 15, lineHeight: 22 }}>{text}</Text>;
                    }
                    const parts = text.split(/(https?:\/\/[^\s]+)/gi);
                    return (
                      <Text style={{ color: ASTRA_APP.textPrimary, fontSize: 15, lineHeight: 22 }}>
                        {parts.map((part, pIdx) =>
                          /^https?:\/\/[^\s]+$/i.test(part) ? (
                            <Text
                              key={pIdx}
                              style={{ color: isMe ? '#dbeafe' : '#38bdf8', textDecorationLine: 'underline' }}
                              onPress={() => Linking.openURL(part).catch(() => showError('Could not open link'))}
                            >
                              {part}
                            </Text>
                          ) : (
                            <Text key={pIdx}>{part}</Text>
                          )
                        )}
                      </Text>
                    );
                  })()}
                  
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginTop: 4, gap: 4 }}>
                    {isMessageStarredByUser((item as any).isStarred, myId) && (
                      <MaterialIcons name="star" size={12} color="#facc15" />
                    )}
                    <Text style={{ color: isMe ? 'rgba(255,255,255,0.75)' : ASTRA_APP.textMuted, fontSize: 11 }}>
                      {item.createdAt ? new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Now'}
                    </Text>
                    {isMe && renderMessageStatusIcon(item, handleRetryMessage)}
                  </View>
                  {item.reactions && item.reactions.length > 0 && (
                    <View style={{
                        position: 'absolute', bottom: -12, right: isMe ? 12 : undefined, left: !isMe ? 12 : undefined,
                        backgroundColor: ASTRA_APP.surfaceRaised, paddingHorizontal: 6, paddingVertical: 2,
                        borderRadius: 12, borderWidth: 1, borderColor: ASTRA_APP.borderStrong,
                    }}>
                      <Text style={{ fontSize: 12 }}>{item.reactions[0].emoji}</Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            }
            
            return (
              <View>
                {showDateBadge && (
                  <View style={{ alignItems: 'center', marginTop: 16, marginBottom: 8 }}>
                    <View style={{ backgroundColor: ASTRA_APP.surfaceSolid, borderWidth: 1, borderColor: ASTRA_APP.border, paddingHorizontal: 12, paddingVertical: 4, borderRadius: ASTRA_APP.radiusPill }}>
                      <Text style={{ color: ASTRA_APP.textMuted, fontSize: 12, fontWeight: '600' }}>
                        {formatDateBadge(item.createdAt)}
                      </Text>
                    </View>
                  </View>
                )}
                {messageBubble}
              </View>
            );
          }}
        />
      )}

      {/* Reply Preview Bar */}
      {replyingToMessage && (
        <View style={{
          backgroundColor: ASTRA_APP.surfaceSolid,
          borderTopWidth: 1, borderTopColor: ASTRA_APP.border,
          padding: 12, paddingHorizontal: 16,
          flexDirection: 'row', alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <View style={{ borderLeftWidth: 3, borderLeftColor: ASTRA_APP.brand, paddingLeft: 10 }}>
            <Text style={{ color: ASTRA_APP.brandText, fontSize: 12, fontWeight: 'bold', marginBottom: 2 }}>
              {replyingToMessage.sender === 'me' || replyingToMessage.sender === 'u1' ? 'You' : otherUser?.name || 'User'}
            </Text>
            <Text style={{ color: ASTRA_APP.textSecondary, fontSize: 13 }} numberOfLines={1}>
              {replyingToMessage.content}
            </Text>
          </View>
          <TouchableOpacity onPress={() => setReplyingToMessage(null)} style={{ padding: 4 }}>
            <MaterialIcons name="close" size={20} color={ASTRA_APP.textMuted} />
          </TouchableOpacity>
        </View>
      )}

      {/* Input Bar or Blocked Notice */}
      {isBlocked ? (
        <View
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            backgroundColor: 'rgba(15, 23, 42, 0.95)',
            borderTopWidth: 1,
            borderTopColor: 'rgba(255, 255, 255, 0.1)',
          }}
        >
          <Text style={{ color: '#94a3b8', fontSize: 14 }}>
            You cannot message a blocked user.
          </Text>
        </View>
      ) : (
        <>
          {typingStatus[chatId as string]?.isTyping && (
            <View style={{ paddingHorizontal: 16, paddingBottom: 8, backgroundColor: 'rgba(15, 23, 42, 0.85)' }}>
              <Text style={{ color: '#94a3b8', fontSize: 12, fontStyle: 'italic' }}>
                {typingStatus[chatId as string]?.userName || 'Someone'} is typing...
              </Text>
            </View>
          )}
          <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            padding: 14,
            backgroundColor: ASTRA_APP.surface,
            borderTopWidth: 1,
            borderTopColor: ASTRA_APP.border,
            gap: 10,
          }}
        >
          {isUploading ? (
            <View style={{ padding: 8 }}>
              <ActivityIndicator size="small" color={ASTRA_APP.brand} />
            </View>
          ) : (
            <TouchableOpacity 
              style={{ padding: 8, opacity: isVerified ? 1 : 0.4 }} 
              onPress={handleAttachMedia}
              disabled={!isVerified || isUploading}
            >
              <Text style={{ fontSize: 20 }}>📎</Text>
            </TouchableOpacity>
          )}
          
          <TextInput
            ref={inputRef}
            value={inputContent}
            onChangeText={handleInputChange}
            placeholder={!isVerified ? "Verifying conversation..." : "Type a message..."}
            placeholderTextColor={ASTRA_APP.textMuted}
            editable={isVerified && !isBlocked}
            style={{
              flex: 1,
              backgroundColor: ASTRA_APP.surfaceRaised,
              borderColor: ASTRA_APP.border,
              borderWidth: 1,
              borderRadius: 24,
              paddingHorizontal: 18,
              paddingVertical: 12,
              color: ASTRA_APP.textPrimary,
              fontSize: 14,
              opacity: isVerified ? 1 : 0.5,
            }}
          />

          <TouchableOpacity 
            style={{ padding: 6, opacity: isVerified ? 1 : 0.4 }} 
            onPress={() => isVerified && setShowGifPicker(true)}
            disabled={!isVerified}
          >
            <Text style={{ color: ASTRA_APP.brandText, fontWeight: '800', fontSize: 12 }}>GIF</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={{ padding: 8, opacity: isVerified ? 1 : 0.4 }} 
            onPress={() => isVerified && setShowEmojiPicker(!showEmojiPicker)}
            disabled={!isVerified}
          >
            <Text style={{ fontSize: 20 }}>😊</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleSendMessage}
            disabled={!isVerified || !inputContent.trim()}
            style={{
              backgroundColor: (isVerified && inputContent.trim()) ? ASTRA_APP.brand : ASTRA_APP.brandGlow,
              borderWidth: 1,
              borderColor: ASTRA_APP.borderStrong,
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: 'center',
              justifyContent: 'center',
              shadowColor: ASTRA_APP.brand,
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: 0.4,
              shadowRadius: 10,
              elevation: 6,
            }}
          >
            <Text style={{ color: ASTRA_APP.textOnBrand, fontWeight: 'bold', fontSize: 18 }}>↑</Text>
          </TouchableOpacity>
        </View>

        {/* Emoji Tray */}
        {showEmojiPicker && (
          <View style={{ backgroundColor: colors.modalBg, padding: 12, borderTopWidth: 1, borderTopColor: colors.rowBorder }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
              {['😊','😂','❤️','👍','🔥','😍','😭','🙏','🎉','💯','🚀','😎','💩','🤡','🥳','✨','🙌','⭐','👀','🏻'].map((emoji, index) => (
                <TouchableOpacity 
                  key={index} 
                  style={{ padding: 8, backgroundColor: colors.iconBg, borderRadius: 12 }}
                  onPress={() => {
                    setInputContent(prev => prev + emoji);
                  }}
                >
                  <Text style={{ fontSize: 22 }}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}
        </>
      )}
      
      <MessageActionMenu
        visible={!!selectedMessage}
        onClose={() => setSelectedMessage(null)}
        isStarred={isMessageStarredByUser(selectedMessage?.isStarred, myId)}
        isMyMessage={
          selectedMessage?.sender === 'me' || 
          (typeof selectedMessage?.sender === 'object' ? selectedMessage?.sender?._id : selectedMessage?.sender) === currentUser?._id
        }
        onAction={async (action) => {
          const msg = selectedMessage;
          setSelectedMessage(null);
          
          if (action === 'reply') {
            setReplyingToMessage(msg);
            setTimeout(() => {
              inputRef.current?.focus();
            }, 100);
          } else if (action === 'copy') {
            await Clipboard.setStringAsync(msg.content || '');
            showSuccess('Message copied to clipboard');
          } else if (action === 'star') {
            try {
              const nextStarred = !isMessageStarredByUser(msg?.isStarred, myId);
              await axiosClient.post(`/messages/${msg._id}/star`);
              dispatch(messageStarToggled({ messageId: msg._id, chatId: chatId as string, isStarred: nextStarred }));
              showSuccess(nextStarred ? 'Message starred.' : 'Message unstarred.');
            } catch (error) {
              console.error('Failed to star message:', error);
            }
          } else if (action === 'delete_me' || action === 'delete') {
            try {
              await axiosClient.delete(`/messages/${msg._id}/delete-for-me`);
              dispatch(messageDeleted({ messageId: msg._id, chatId: chatId as string }));
            } catch (error) {
              console.error('Failed to delete message for me:', error);
            }
          } else if (action === 'delete_everyone') {
            try {
              await axiosClient.delete(`/messages/${msg._id}/delete-for-everyone`);
              dispatch(messageDeleted({ messageId: msg._id, chatId: chatId as string }));
            } catch (error) {
              console.error('Failed to delete message for everyone:', error);
            }
          } else if (action === 'clear_chat') {
            try {
              await axiosClient.delete(`/chats/${chatId}/clear`);
              dispatch(clearChatMessages(chatId as string));
              await deleteLocalChatAtomic(chatId as string).catch(() => {});
              showSuccess('Chat cleared successfully.');
            } catch (error) {
              console.error('Failed to clear chat:', error);
            }
          } else if (action === 'forward') {
            setForwardingMessage(msg);
          } else if (action.startsWith('react:')) {
            const emoji = action.split(':')[1];
            try {
              await axiosClient.post(ENDPOINTS.CHAT.REACT(msg._id), { emoji });
              dispatch(reactionUpdated({ messageId: msg._id, chatId: chatId as string, reactions: [{ user: 'me', emoji }] }));
            } catch (error) {
              console.error('Failed to react to message:', error);
            }
          }
        }}
      />

      {/* Forward Modal */}
      {forwardingMessage && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.8)', zIndex: 1000, justifyContent: 'center', alignItems: 'center' }}>
          <View style={{ backgroundColor: '#1e293b', width: '85%', borderRadius: 16, overflow: 'hidden' }}>
            <View style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.1)', flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: '#fff', fontSize: 18, fontWeight: 'bold' }}>Forward to...</Text>
              <TouchableOpacity onPress={() => setForwardingMessage(null)}>
                <MaterialIcons name="close" size={24} color="#94a3b8" />
              </TouchableOpacity>
            </View>
            <FlatList
              data={conversations}
              keyExtractor={(item: any) => item._id}
              style={{ maxHeight: 300 }}
              renderItem={({ item }: any) => (
                <TouchableOpacity
                  style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)', flexDirection: 'row', alignItems: 'center', gap: 12 }}
                  onPress={() => {
                    const myUserId = currentUser?._id || currentUser?.id;
                    if (!isValidObjectId(item?._id) || !isUserParticipant(item, myUserId)) {
                      showError('Cannot forward message to an unverified conversation');
                      return;
                    }
                    dispatch(sendMessage({ chatId: item._id, content: forwardingMessage.content }));
                    setForwardingMessage(null);
                    showSuccess('Message forwarded successfully.');
                  }}
                >
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' }}>
                    <Text style={{ color: '#fff', fontWeight: 'bold' }}>{item.name ? item.name.substring(0,2) : 'U'}</Text>
                  </View>
                  <Text style={{ color: '#f8fafc', fontSize: 16 }}>{item.isGroup ? item.name : 'User'}</Text>
                </TouchableOpacity>
              )}
            />
          </View>
        </View>
      )}

      <ChatProfilePanel 
        visible={isProfilePanelVisible}
        onClose={() => setProfilePanelVisible(false)}
        user={otherUser}
        chatId={chatId as string}
      />

      {/* Pre-send Media Preview Modal */}
      <Modal visible={!!pendingAttachment} transparent animationType="slide" onRequestClose={() => setPendingAttachment(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', padding: 20 }}>
          {pendingAttachment?.type === 'video' ? (
            <Video
              source={{ uri: pendingAttachment.uri }}
              style={{ width: '100%', height: 320, borderRadius: 16, backgroundColor: '#0f172a' }}
              useNativeControls
              resizeMode={ResizeMode.CONTAIN}
            />
          ) : (
            <Image
              source={{ uri: pendingAttachment?.uri }}
              style={{ width: '100%', height: 320, borderRadius: 16, backgroundColor: '#0f172a' }}
              resizeMode="contain"
            />
          )}
          <TextInput
            value={pendingAttachment?.caption || ''}
            onChangeText={(caption) => setPendingAttachment((p) => (p ? { ...p, caption } : null))}
            placeholder="Add a caption..."
            placeholderTextColor="#94a3b8"
            style={{
              marginTop: 14, backgroundColor: '#1e293b', color: '#fff',
              borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12, fontSize: 14,
            }}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 14 }}>
            <TouchableOpacity
              onPress={() => setPendingAttachment(null)}
              style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12, backgroundColor: '#334155' }}
            >
              <Text style={{ color: '#e2e8f0', fontWeight: '600' }}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleConfirmSendAttachment}
              style={{ paddingHorizontal: 22, paddingVertical: 10, borderRadius: 12, backgroundColor: ASTRA_APP.brand }}
            >
              <Text style={{ color: '#fff', fontWeight: '700' }}>Send</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <MediaLightboxModal
        visible={!!lightboxMedia}
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
      />

      <GIFPickerModal
        visible={showGifPicker}
        onClose={() => setShowGifPicker(false)}
        onSelect={(gifUrl) => {
          setShowGifPicker(false);
          dispatch(sendMessage({ chatId: chatId as string, content: 'Sent a GIF', fileUrl: gifUrl, type: 'image' }));
        }}
      />

      {/* Top-Right 3-Dots Chat Options Menu */}
      <Modal visible={showOptionsMenu} transparent animationType="fade" onRequestClose={() => setShowOptionsMenu(false)}>
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setShowOptionsMenu(false)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-start', alignItems: 'flex-end', paddingTop: 76, paddingRight: 16 }}
        >
          <View style={{ backgroundColor: ASTRA_APP.surfaceSolid, borderWidth: 1, borderColor: ASTRA_APP.border, borderRadius: 14, width: 210, overflow: 'hidden' }}>
            <TouchableOpacity
              style={{ paddingHorizontal: 16, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: ASTRA_APP.border }}
              onPress={() => { setShowOptionsMenu(false); setProfilePanelVisible(true); }}
            >
              <Text style={{ color: ASTRA_APP.textPrimary, fontSize: 14 }}>View Contact Info</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={{ paddingHorizontal: 16, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: ASTRA_APP.border }}
              onPress={() => { setShowOptionsMenu(false); setShowSearchBar(true); }}
            >
              <Text style={{ color: ASTRA_APP.textPrimary, fontSize: 14 }}>Search Messages</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={{ paddingHorizontal: 16, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: ASTRA_APP.border }}
              onPress={async () => {
                setShowOptionsMenu(false);
                try {
                  if (isMuted) {
                    await axiosClient.delete(`/chats/${chatId}/mute`);
                    setIsMuted(false);
                    showSuccess('Notifications unmuted');
                  } else {
                    await axiosClient.post(`/chats/${chatId}/mute`);
                    setIsMuted(true);
                    showSuccess('Notifications muted');
                  }
                } catch {
                  showError(isMuted ? 'Failed to unmute chat' : 'Failed to mute chat');
                }
              }}
            >
              <Text style={{ color: ASTRA_APP.textPrimary, fontSize: 14 }}>
                {isMuted ? 'Unmute Notifications' : 'Mute Notifications'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={{ paddingHorizontal: 16, paddingVertical: 13 }}
              onPress={async () => {
                setShowOptionsMenu(false);
                try {
                  await axiosClient.delete(`/chats/${chatId}/clear`);
                  dispatch(clearChatMessages(chatId as string));
                  await deleteLocalChatAtomic(chatId as string).catch(() => {});
                  showSuccess('Chat cleared');
                } catch {
                  showError('Failed to clear chat');
                }
              }}
            >
              <Text style={{ color: '#ef4444', fontSize: 14 }}>Clear Chat</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </KeyboardAvoidingView>
  );
}
