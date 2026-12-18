import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, TextInput,
  ActivityIndicator, StyleSheet, Platform, StatusBar, Image, ScrollView
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSelector, useDispatch } from 'react-redux';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { fetchConversations, messageReceived } from '../../../src/features/chat/chatSlice';
import { fetchGroups, createGroup } from '../../../src/features/groups/groupSlice';
import { updateUser } from '../../../src/features/auth/authSlice';
import { SOCKET_SERVER_URL, ENDPOINTS } from '../../../src/core/api/endpoints';
import { getMediaUrl } from '../../../src/utils/mediaUtils';
import { socketClient } from '../../../src/core/socket/socketClient';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { usePresence } from '../../../src/hooks/usePresence';
import { useTheme } from '../../../src/hooks/useTheme';
import { useToast } from '../../../src/context/ToastContext';
import { useAlert } from '../../../src/context/AlertContext';
import { ModalWrapper } from '../../../src/components/ui/ModalWrapper';
import { ChatSkeleton } from '../../../src/components/ui/ChatSkeleton';

const FILTERS = ['All Messages', 'Unread', 'Groups', 'Direct'];

export default function ChatListScreen() {
  const router = useRouter();
  const dispatch = useDispatch<any>();
  const { isDark, colors } = useTheme();
  const { showSuccess, showError } = useToast();
  const { showAlert } = useAlert();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchInputText, setSearchInputText] = useState('');
  const searchTimeout = useRef<any>(null);

  const handleSearchChange = (text: string) => {
    setSearchInputText(text);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    searchTimeout.current = setTimeout(() => {
      setSearchQuery(text);
    }, 300);
  };

  const [activeFilter, setActiveFilter] = useState('All Messages');
  const [showNewChat, setShowNewChat] = useState(false);
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [friends, setFriends] = useState<any[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'direct' | 'groups'>('direct');

  const { conversations, isLoading, error } = useSelector((state: any) => state.chat);
  const groupsState = useSelector((state: any) => state.groups);
  const groups = Array.isArray(groupsState?.groups) ? groupsState.groups : (Array.isArray(groupsState) ? groupsState : []);
  const currentUser = useSelector((state: any) => state.auth.user);
  const { isOnline } = usePresence();

  useFocusEffect(
    React.useCallback(() => {
      dispatch(fetchConversations());
      dispatch(fetchGroups());
      fetchFriendsList();
      axiosClient.get(ENDPOINTS.AUTH.ME).then(res => {
        const u = res.data?.data?.user || res.data?.user;
        if (u) {
          dispatch(updateUser(u));
        }
      }).catch(() => {});
      if (currentUser?.handle) {
        axiosClient.get(ENDPOINTS.USERS.PROFILE(currentUser.handle)).then(res => {
          const u = res.data?.data?.user || res.data?.user;
          if (u) {
            dispatch(updateUser(u));
          }
        }).catch(() => {});
      }
    }, [dispatch, currentUser?.handle])
  );

  const fetchFriendsList = async () => {
    try {
      setFriendsLoading(true);
      const res = await axiosClient.get(ENDPOINTS.FRIENDS.ALL);
      const payload = res.data?.friends || res.data?.data?.friends || res.data?.data || res.data || [];
      setFriends(Array.isArray(payload) ? payload : []);
    } catch {
      // Non-fatal fallback
    } finally {
      setFriendsLoading(false);
    }
  };

  useEffect(() => {
    dispatch(fetchConversations());
    dispatch(fetchGroups());
    fetchFriendsList();
    if (currentUser?.handle) {
      axiosClient.get(ENDPOINTS.USERS.PROFILE(currentUser.handle)).then(res => {
        const u = res.data?.data?.user || res.data?.user;
        if (u) {
          dispatch(updateUser(u));
        }
      }).catch(() => {});
    }

    const onNewMessage = (data: any) => {
      const msg = data.message ?? data;
      const chatId = data.chatId ?? msg.chat;
      if (chatId) {
        dispatch(messageReceived({ chatId, message: msg }));
        dispatch(fetchConversations()); // refresh last message preview
      }
    };

    return socketClient.onSocketChange((socket) => {
      if (!socket) return;
      socket.on('chat:message', onNewMessage);
      return () => {
        socket.off('chat:message', onNewMessage);
      };
    });
  }, [dispatch]);

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) return;
    setCreatingGroup(true);
    try {
      await dispatch(createGroup({ name: newGroupName.trim(), description: newGroupDesc.trim() })).unwrap();
      setShowCreateGroupModal(false);
      setNewGroupName('');
      setNewGroupDesc('');
      dispatch(fetchGroups());
      showSuccess('Group created successfully!');
    } catch (e: any) {
      showError(e || 'Failed to create group');
    } finally {
      setCreatingGroup(false);
    }
  };

  const openNewChat = async () => {
    setShowNewChat(true);
    setFriendsLoading(true);
    try {
      const res = await axiosClient.get(ENDPOINTS.FRIENDS.ALL);
      const payload = res.data?.friends || res.data?.data?.friends || res.data?.data || res.data || [];
      setFriends(Array.isArray(payload) ? payload : []);
    } catch {
      showError('Could not load friends');
    } finally {
      setFriendsLoading(false);
    }
  };

  const startChat = async (targetUser: any) => {
    try {
      const targetUserId = typeof targetUser === 'string' ? targetUser : (targetUser._id || targetUser.id);
      const targetName = typeof targetUser === 'object' ? (targetUser.name || targetUser.displayName || targetUser.username || (targetUser.handle ? `@${targetUser.handle.replace(/^@+/, '')}` : 'User')) : 'User';
      const targetAvatar = typeof targetUser === 'object' ? (targetUser.avatar?.url || targetUser.avatar || '') : '';
      const targetHandle = typeof targetUser === 'object' ? targetUser.handle : undefined;

      const res = await axiosClient.post(ENDPOINTS.CHAT.INDIVIDUAL, { 
        userId: targetUserId,
        participantHandle: targetHandle 
      });
      const chatId = res.data?.data?.chat?._id || res.data?.data?.chat?.id || res.data?.chatId || res.data?.data?._id || res.data?._id;
      setShowNewChat(false);
      if (chatId && /^[0-9a-fA-F]{24}$/.test(chatId)) {
        router.push({
          pathname: `/(tabs)/chats/${chatId}`,
          params: {
            recipientId: targetUserId,
            recipientName: targetName,
            recipientAvatar: targetAvatar,
            handle: targetHandle
          }
        } as any);
      } else {
        showError('Could not start conversation');
      }
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Could not start conversation');
    }
  };

  const getFullAvatarUrl = (path: any) => {
    return getMediaUrl(path);
  };

  const getOtherUser = (participants: any[]) => {
    if (!participants || !Array.isArray(participants)) return {};
    const myId = currentUser?._id || currentUser?.id;
    const found = participants.find((p: any) => {
      const pId = typeof p === 'string' ? p : (p?._id || p?.id);
      return pId && pId !== myId;
    }) || participants[0];

    if (!found) return {};
    if (typeof found === 'string') {
      const matched = friends.find((f: any) => (f._id || f.id) === found);
      return matched || { _id: found };
    }
    return found;
  };

  // Combine chat conversations and dedicated groups from the groups collection
  const allGroupItems = [
    ...(conversations || []).filter((c: any) => c.isGroup === true || c.type === 'group' || c.type === 'community' || Boolean(c.name && c.name.trim()) || (Array.isArray(c.participants) && c.participants.length > 2)),
    ...(groups || []).map((g: any) => ({
      _id: g._id,
      name: g.name,
      description: g.description,
      isGroup: true,
      type: 'group',
      isDedicatedGroup: true,
      lastMessage: g.lastMessage || { content: `${g.memberCount || g.members?.length || 0} members` }
    }))
  ];

  // Remove duplicates by _id
  const uniqueGroupItems = Array.from(new Map(allGroupItems.map(item => [item._id, item])).values());

  const filtered = activeTab === 'groups'
    ? uniqueGroupItems.filter((g: any) => (g.name || '').toLowerCase().includes(searchQuery.toLowerCase()))
    : (conversations || []).filter((c: any) => {
        const otherUser = getOtherUser(c.participants);
        const name = (c.name || otherUser.name || otherUser.displayName || otherUser.username || '').toLowerCase();
        const matchSearch = name.includes(searchQuery.toLowerCase());
        const isGroup = c.isGroup === true || c.type === 'group' || c.type === 'community' || Boolean(c.name && c.name.trim()) || (Array.isArray(c.participants) && c.participants.length > 2);
        return matchSearch && !isGroup;
      });

  const getAvatarColors = (index: number) => {
    const colors = [
      ['#1d4ed8', '#4338ca'], ['#7c3aed', '#db2777'],
      ['#e11d48', '#f97316'], ['#0891b2', '#0d9488'],
    ];
    return colors[index % colors.length];
  };

  const getName = (item: any) => {
    if (item.isGroup || item.type === 'group') return item.name || 'Group Chat';
    const other = getOtherUser(item.participants);
    return other.name || other.displayName || other.username || (other.handle ? `@${other.handle.replace(/^@+/, '')}` : '') || (other.email ? other.email.split('@')[0] : '') || 'User';
  };

  const getInitials = (name: string) => name ? name.substring(0, 2).toUpperCase() : 'U';

  return (
    <View style={[s.root, { backgroundColor: colors.bg }]}>
      <StatusBar barStyle={colors.statusBar} />
      <View style={[s.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.headerBorder }]}>
        <TouchableOpacity style={[s.headerIconBtn, { backgroundColor: colors.iconBg }]} onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} activeOpacity={0.7}>
          <Feather name="arrow-left" size={24} color={colors.iconColor} />
        </TouchableOpacity>
        <View style={s.headerUserSection}>
          <View style={s.headerAvatarWrap}>
            {currentUser?.avatar ? (
              <Image 
                source={{ uri: getFullAvatarUrl(currentUser.avatar) }} 
                style={s.headerAvatar} 
                resizeMode="cover"
              />
            ) : (
              <View style={[s.headerAvatar, { backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' }]}>
                <Text style={{ color: '#fff', fontWeight: 'bold' }}>{getInitials(currentUser?.name)}</Text>
              </View>
            )}
            <View style={[s.headerOnlineDot, { borderColor: colors.headerBg }]} />
          </View>
          <Text style={[s.headerUserName, { color: colors.textPrimary }]}>{currentUser?.name || 'User'}</Text>
        </View>
        <TouchableOpacity style={[s.headerIconBtn, { backgroundColor: colors.iconBg }]} onPress={() => router.push('/(tabs)' as any)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} activeOpacity={0.7}>
          <Feather name="home" size={24} color={colors.iconColor} />
        </TouchableOpacity>
        <TouchableOpacity style={[s.headerIconBtn, { backgroundColor: colors.iconBg }]} onPress={openNewChat} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} activeOpacity={0.7}>
          <Feather name="edit" size={22} color="#3b82f6" />
        </TouchableOpacity>
      </View>

      {/* New Chat Modal */}
      <ModalWrapper
        visible={showNewChat}
        onClose={() => setShowNewChat(false)}
        title="New Conversation"
        position="bottom"
      >
        {friendsLoading ? (
          <ActivityIndicator size="large" color="#3b82f6" style={{ marginVertical: 20 }} />
        ) : (
          <FlatList
            data={friends}
            keyExtractor={(item) => item._id}
            style={{ maxHeight: 350 }}
            renderItem={({ item }) => (
              <TouchableOpacity
                onPress={() => startChat(item)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}
              >
                {item.avatar ? (
                  <Image 
                    source={{ uri: getFullAvatarUrl(item.avatar) }} 
                    style={{ width: 44, height: 44, borderRadius: 22, overflow: 'hidden' }} 
                    resizeMode="cover"
                  />
                ) : (
                  <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' }}>
                    <Text style={{ color: '#fff', fontWeight: 'bold' }}>{(item.name || item.username || 'U').substring(0, 2).toUpperCase()}</Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.textPrimary, fontWeight: 'bold' }}>{item.name || item.username}</Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12 }}>@{item.handle || item.username}</Text>
                </View>
                {isOnline(item._id) && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#22c55e' }} />}
              </TouchableOpacity>
            )}
            ListEmptyComponent={<Text style={{ color: colors.textMuted, textAlign: 'center', marginVertical: 20 }}>No friends found</Text>}
          />
        )}
      </ModalWrapper>

      <View style={s.content}>
        {/* Search */}
        <View style={[s.searchBar, { backgroundColor: colors.inputBg, borderWidth: 1, borderColor: colors.inputBorder }]}>
          <MaterialIcons name="search" size={16} color={colors.textMuted} />
          <TextInput
            value={searchInputText}
            onChangeText={handleSearchChange}
            placeholder="Search conversations & messages..."
            placeholderTextColor={colors.textMuted}
            style={[s.searchInput, { color: colors.textPrimary }]}
          />
          {searchInputText.length > 0 && (
            <TouchableOpacity onPress={() => { setSearchInputText(''); setSearchQuery(''); }} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} activeOpacity={0.7}>
              <MaterialIcons name="close" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        {/* Segmented Control & Create Group Button */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <View style={[s.segmentedControl, { backgroundColor: colors.iconBg, flex: 1, marginBottom: 0 }]}>
            <TouchableOpacity 
              style={[s.segmentBtn, activeTab === 'direct' && s.segmentBtnActive]} 
              onPress={() => setActiveTab('direct')}
            >
              <Text style={[s.segmentText, { color: colors.textSecondary }, activeTab === 'direct' && s.segmentTextActive]}>Messages</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={[s.segmentBtn, activeTab === 'groups' && s.segmentBtnActive]} 
              onPress={() => setActiveTab('groups')}
            >
              <Text style={[s.segmentText, { color: colors.textSecondary }, activeTab === 'groups' && s.segmentTextActive]}>Groups</Text>
            </TouchableOpacity>
          </View>
          {activeTab === 'groups' && (
            <TouchableOpacity 
              style={{ backgroundColor: '#3b82f6', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, marginLeft: 8, flexDirection: 'row', alignItems: 'center', gap: 4 }}
              onPress={() => setShowCreateGroupModal(true)}
            >
              <Feather name="plus" size={16} color="#fff" />
              <Text style={{ color: '#fff', fontSize: 13, fontWeight: 'bold' }}>New Group</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Create Group Modal */}
        <ModalWrapper
          visible={showCreateGroupModal}
          onClose={() => setShowCreateGroupModal(false)}
          title="Create New Group"
          position="center"
        >
          <Text style={{ color: colors.textSecondary, fontSize: 13, marginBottom: 6 }}>Group Name *</Text>
          <TextInput 
            style={{ backgroundColor: colors.inputBg, borderRadius: 12, padding: 12, color: colors.textPrimary, fontSize: 15, marginBottom: 14, borderWidth: 1, borderColor: colors.inputBorder }}
            value={newGroupName}
            onChangeText={setNewGroupName}
            placeholder="e.g. Developers Hub"
            placeholderTextColor={colors.textMuted}
          />
          <Text style={{ color: colors.textSecondary, fontSize: 13, marginBottom: 6 }}>Description (Optional)</Text>
          <TextInput 
            style={{ backgroundColor: colors.inputBg, borderRadius: 12, padding: 12, color: colors.textPrimary, fontSize: 15, marginBottom: 20, borderWidth: 1, borderColor: colors.inputBorder, height: 80 }}
            value={newGroupDesc}
            onChangeText={setNewGroupDesc}
            placeholder="What is this group about?"
            placeholderTextColor={colors.textMuted}
            multiline
          />
          <TouchableOpacity 
            style={{ backgroundColor: '#3b82f6', paddingVertical: 14, borderRadius: 12, alignItems: 'center' }}
            onPress={handleCreateGroup}
            disabled={creatingGroup || !newGroupName.trim()}
          >
            {creatingGroup ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={{ color: '#fff', fontSize: 15, fontWeight: 'bold' }}>Create Group Now</Text>
            )}
          </TouchableOpacity>
        </ModalWrapper>

        {/* States */}
        {isLoading && <ChatSkeleton />}
        {error && <Text style={s.errorText}>{error}</Text>}
        {!isLoading && !error && filtered.length === 0 && (
          <View style={s.emptyState}>
            <MaterialIcons name="chat-bubble-outline" size={40} color={colors.textMuted} />
            <Text style={[s.emptyTitle, { color: colors.textSecondary }]}>No {activeTab} found</Text>
            <Text style={[s.emptySubtitle, { color: colors.textMuted }]}>Start a new conversation or create a group to get going!</Text>
          </View>
        )}

        {/* Conversations List */}
        {!isLoading && (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item._id}
            refreshing={isLoading}
            onRefresh={() => {
              dispatch(fetchConversations());
              fetchFriendsList();
            }}
            initialNumToRender={8}
            maxToRenderPerBatch={8}
            windowSize={7}
            removeClippedSubviews={Platform.OS === 'android'}
            contentContainerStyle={{ paddingBottom: 20 }}
            ListHeaderComponent={
              activeTab === 'direct' && friends.length > 0 ? (
                <View style={{ marginBottom: 16 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                      Start Chat with Friends
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>{friends.length} friends</Text>
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 4 }}>
                    {friends.map((friend, idx) => {
                      const fId = friend._id || friend.id;
                      const fName = friend.name || friend.displayName || friend.username || (friend.handle ? `@${friend.handle.replace(/^@+/, '')}` : 'User');
                      const fAvatar = friend.avatar?.url || friend.avatar;
                      const online = isOnline(fId);
                      return (
                        <TouchableOpacity
                          key={`suggested-friend-${fId}-${idx}`}
                          onPress={() => startChat(friend)}
                          activeOpacity={0.7}
                          style={{ alignItems: 'center', width: 68 }}
                        >
                          <View style={{ position: 'relative' }}>
                            {fAvatar ? (
                              <Image 
                                source={{ uri: getFullAvatarUrl(fAvatar) }} 
                                style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: colors.subCardBg, overflow: 'hidden' }} 
                                resizeMode="cover"
                              />
                            ) : (
                              <View style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' }}>
                                <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 16 }}>
                                  {fName.substring(0, 2).toUpperCase()}
                                </Text>
                              </View>
                            )}
                            {online && (
                              <View style={{ position: 'absolute', bottom: 1, right: 1, width: 12, height: 12, borderRadius: 6, backgroundColor: '#22c55e', borderWidth: 2, borderColor: colors.bg }} />
                            )}
                          </View>
                          <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 12, marginTop: 6, textAlign: 'center', fontWeight: '500' }}>
                            {fName.split(' ')[0]}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              ) : null
            }
            renderItem={({ item, index }) => {
              const name = getName(item);
              const otherUser = getOtherUser(item.participants);
              const userOnline = isOnline(otherUser?._id);
              const [c1, c2] = getAvatarColors(index);
              
              const isGroup = item.isGroup || item.type === 'group';

              return (
                <TouchableOpacity 
                  onPress={() => {
                    if (isGroup || item.isDedicatedGroup) {
                      router.push(`/(tabs)/chats/groups/${item._id}` as any);
                    } else {
                      router.push({
                        pathname: `/(tabs)/chats/${item._id}`,
                        params: {
                          recipientId: otherUser?._id || otherUser?.id,
                          recipientName: name,
                          recipientAvatar: otherUser?.avatar?.url || otherUser?.avatar || '',
                          handle: otherUser?.handle
                        }
                      } as any);
                    }
                  }} 
                  style={[s.convRow, { borderBottomWidth: 1, borderBottomColor: colors.rowBorder }]}
                >
                  <View style={s.convAvatarWrap}>
                    {isGroup ? (
                       <View style={s.groupIconWrap}>
                         <MaterialIcons name="group" size={24} color="#d946ef" />
                       </View>
                    ) : otherUser?.avatar ? (
                      <Image 
                        source={{ uri: getFullAvatarUrl(otherUser.avatar) }} 
                        style={s.convAvatarImage} 
                        resizeMode="cover"
                      />
                    ) : (
                      <View style={[s.convAvatar, { backgroundColor: c1 }]}>
                        <Text style={s.convAvatarText}>{getInitials(name)}</Text>
                      </View>
                    )}
                    {!isGroup && userOnline && <View style={[s.onlineDot, { borderColor: colors.bg }]} />}
                  </View>
                  <View style={s.convBody}>
                    <Text style={[s.convName, { color: colors.textPrimary }]} numberOfLines={1}>{name}</Text>
                    <Text style={[s.convPreview, { color: colors.textSecondary }]} numberOfLines={1}>
                      {(() => {
                        if (isGroup) return `${item.participants?.length || 0} members`;
                        const lastMsg = item.lastMessage;
                        if (!lastMsg) return 'No messages yet';

                        const privacy = currentUser?.privacySettings || {};
                        const mode = privacy.messagePreviewMode || 
                          (privacy.showMessagePreview === false 
                            ? (privacy.showMessageTypePreview !== false ? 'type_only' : 'generic')
                            : 'full');

                        // Option 1: Full Content
                        if (mode === 'full') {
                          return lastMsg.content || 'Message';
                        }

                        // Option 3: Message Type (Text, Photo, Video, Audio, Document, GIF, Sticker, etc.)
                        if (mode === 'type_only') {
                          const msgType = lastMsg.type || lastMsg.messageType;
                          const attachment = Array.isArray(lastMsg.attachments) && lastMsg.attachments.length > 0 ? lastMsg.attachments[0] : null;
                          const mime = (attachment?.type || lastMsg.mimetype || '').toLowerCase();

                          if (mime.includes('gif') || msgType === 'gif') return '👾 GIF';
                          if (msgType === 'sticker' || mime.includes('sticker')) return '🎨 Sticker';
                          if (msgType === 'image' || mime.includes('image')) return '📷 Photo';
                          if (msgType === 'video' || mime.includes('video')) return '🎥 Video';
                          if (msgType === 'audio' || mime.includes('audio')) return '🎵 Audio';
                          if (msgType === 'file' || mime.includes('pdf') || mime.includes('document')) return '📄 Document';
                          if (msgType === 'location') return '📍 Location';
                          if (msgType === 'contact') return '👤 Contact';
                          if (msgType === 'poll') return '📊 Poll';
                          if (msgType === 'call') return '📞 Call';
                          return 'Text';
                        }

                        // Option 2: Hardcoded Text ("Message")
                        return 'Message';
                      })()}
                    </Text>
                  </View>
                  <Text style={[s.convTime, { color: colors.textMuted }]}>
                    {item.lastMessageAt
                      ? new Date(item.lastMessageAt).toLocaleDateString([], { day: '2-digit', month: '2-digit', year: 'numeric' })
                      : 'Just now'}
                  </Text>
                </TouchableOpacity>
              );
            }}
          />
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0f1524' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingBottom: 16,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 12 : 12,
    backgroundColor: '#161c2d',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  headerIconBtn: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.05)',
    justifyContent: 'center', alignItems: 'center',
  },
  headerUserSection: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerAvatarWrap: { position: 'relative' },
  headerAvatar: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden' },
  headerOnlineDot: {
    position: 'absolute', bottom: 0, right: 0, width: 12, height: 12,
    borderRadius: 6, backgroundColor: '#22c55e', borderWidth: 2, borderColor: '#161c2d',
  },
  headerUserName: { color: '#f8fafc', fontSize: 18, fontWeight: 'bold' },
  content: { flex: 1, paddingHorizontal: 16 },
  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 20, 
    paddingHorizontal: 16, paddingVertical: 12,
    marginVertical: 16,
  },
  searchInput: { flex: 1, color: '#f8fafc', fontSize: 15 },
  segmentedControl: {
    flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 12, padding: 4, marginBottom: 16,
  },
  segmentBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 8 },
  segmentBtnActive: { backgroundColor: '#3b82f6' },
  segmentText: { color: '#94a3b8', fontSize: 14, fontWeight: 'bold' },
  segmentTextActive: { color: '#ffffff' },
  convRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, gap: 16,
  },
  convAvatarWrap: { position: 'relative' },
  convAvatarImage: { width: 56, height: 56, borderRadius: 28, overflow: 'hidden' },
  convAvatar: {
    width: 56, height: 56, borderRadius: 28,
    alignItems: 'center', justifyContent: 'center',
  },
  convAvatarText: { color: '#ffffff', fontWeight: 'bold', fontSize: 18 },
  onlineDot: {
    position: 'absolute', bottom: 2, right: 2,
    width: 14, height: 14, borderRadius: 7,
    backgroundColor: '#22c55e', borderWidth: 2, borderColor: '#0f1524',
  },
  groupIconWrap: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: 'rgba(217, 70, 239, 0.15)',
    alignItems: 'center', justifyContent: 'center',
  },
  convBody: { flex: 1, justifyContent: 'center', gap: 4 },
  convName: { color: '#f8fafc', fontWeight: 'bold', fontSize: 16 },
  convTime: { color: '#64748b', fontSize: 12 },
  convPreview: { color: '#94a3b8', fontSize: 14 },
  sectionHeader: {
    color: '#64748b', fontSize: 12, fontWeight: 'bold', 
    letterSpacing: 1, marginBottom: 12, marginTop: 10,
  },
  errorText: { color: '#f43f5e', textAlign: 'center', marginTop: 20 },
  emptyState: { alignItems: 'center', marginTop: 60, gap: 8 },
  emptyTitle: { color: '#475569', fontSize: 15, fontWeight: 'bold' },
  emptySubtitle: { color: '#334155', fontSize: 12 },
});

