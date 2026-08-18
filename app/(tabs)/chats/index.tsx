import React, { useState, useEffect } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, TextInput,
  ActivityIndicator, StyleSheet, Platform, StatusBar, Image, Modal, Alert
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSelector, useDispatch } from 'react-redux';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { fetchConversations, messageReceived } from '../../../src/features/chat/chatSlice';
import { SOCKET_SERVER_URL, ENDPOINTS } from '../../../src/core/api/endpoints';
import { socketClient } from '../../../src/core/socket/socketClient';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { usePresence } from '../../../src/hooks/usePresence';

const FILTERS = ['All Messages', 'Unread', 'Groups', 'Direct'];

export default function ChatListScreen() {
  const router = useRouter();
  const dispatch = useDispatch<any>();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('All Messages');
  const [showNewChat, setShowNewChat] = useState(false);
  const [friends, setFriends] = useState<any[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(false);

  const { conversations, isLoading, error } = useSelector((state: any) => state.chat);
  const currentUser = useSelector((state: any) => state.auth.user);
  const { isOnline } = usePresence();

  useEffect(() => {
    dispatch(fetchConversations());

    const socket = socketClient.getSocket();
    if (!socket) return;

    const onNewMessage = (data: any) => {
      const msg = data.message ?? data;
      const chatId = data.chatId ?? msg.chat;
      if (chatId) {
        dispatch(messageReceived({ chatId, message: msg }));
        dispatch(fetchConversations()); // refresh last message preview
      }
    };
    socket.on('chat:message', onNewMessage);
    return () => { socket.off('chat:message', onNewMessage); };
  }, [dispatch]);

  const openNewChat = async () => {
    setShowNewChat(true);
    setFriendsLoading(true);
    try {
      const res = await axiosClient.get(ENDPOINTS.FRIENDS.ALL);
      setFriends(res.data.data || res.data || []);
    } catch {
      Alert.alert('Error', 'Could not load friends');
    } finally {
      setFriendsLoading(false);
    }
  };

  const startChat = async (userId: string) => {
    try {
      const res = await axiosClient.post(ENDPOINTS.CHAT.INDIVIDUAL, { recipientId: userId });
      const chatId = res.data.data?._id || res.data._id || res.data.chatId;
      setShowNewChat(false);
      if (chatId) router.push(`/(tabs)/chats/${chatId}` as any);
    } catch {
      Alert.alert('Error', 'Could not start conversation');
    }
  };

  const getFullAvatarUrl = (path: string) => {
    if (!path) return null;
    if (path.startsWith('http')) return path;
    return `${SOCKET_SERVER_URL}/${path}`;
  };

  const getOtherUser = (participants: any[]) => {
    if (!participants) return {};
    return participants.find((p: any) => p._id !== currentUser?._id) || participants[0] || {};
  };

  const filtered = (conversations || []).filter((c: any) => {
    const otherUser = getOtherUser(c.participants);
    const name = (c.name || otherUser.name || '').toLowerCase();
    const matchSearch = name.includes(searchQuery.toLowerCase());
    const isGroup = c.isGroup || c.type === 'group';
    if (activeFilter === 'Groups') return matchSearch && isGroup;
    if (activeFilter === 'Direct') return matchSearch && !isGroup;
    if (activeFilter === 'Unread') return matchSearch && (c.unreadCount > 0);
    return matchSearch;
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
    return getOtherUser(item.participants).name || 'Unknown User';
  };

  const getInitials = (name: string) => name ? name.substring(0, 2).toUpperCase() : 'U';

  return (
    <View style={s.root}>
      <View style={s.header}>
        <TouchableOpacity style={s.headerIconBtn} onPress={() => router.back()}>
          <Feather name="arrow-left" size={24} color="#e2e8f0" />
        </TouchableOpacity>
        <View style={s.headerUserSection}>
          <View style={s.headerAvatarWrap}>
            {currentUser?.avatar ? (
              <Image source={{ uri: getFullAvatarUrl(currentUser.avatar) }} style={s.headerAvatar} />
            ) : (
              <View style={[s.headerAvatar, { backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' }]}>
                <Text style={{ color: '#fff', fontWeight: 'bold' }}>{getInitials(currentUser?.name)}</Text>
              </View>
            )}
            <View style={s.headerOnlineDot} />
          </View>
          <Text style={s.headerUserName}>{currentUser?.name || 'User'}</Text>
        </View>
        <TouchableOpacity style={s.headerIconBtn} onPress={() => router.push('/(tabs)/index' as any)}>
          <Feather name="home" size={24} color="#94a3b8" />
        </TouchableOpacity>
        <TouchableOpacity style={s.headerIconBtn} onPress={openNewChat}>
          <Feather name="edit" size={22} color="#3b82f6" />
        </TouchableOpacity>
      </View>

      {/* New Chat Modal */}
      <Modal visible={showNewChat} animationType="slide" transparent onRequestClose={() => setShowNewChat(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#0f1524', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '70%' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <Text style={{ color: '#fff', fontSize: 18, fontWeight: 'bold' }}>New Conversation</Text>
              <TouchableOpacity onPress={() => setShowNewChat(false)}>
                <Feather name="x" size={24} color="#94a3b8" />
              </TouchableOpacity>
            </View>
            {friendsLoading ? (
              <ActivityIndicator size="large" color="#3b82f6" style={{ marginTop: 20 }} />
            ) : (
              <FlatList
                data={friends}
                keyExtractor={(item) => item._id}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    onPress={() => startChat(item._id)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}
                  >
                    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' }}>
                      <Text style={{ color: '#fff', fontWeight: 'bold' }}>{(item.name || item.username || 'U').substring(0, 2).toUpperCase()}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: '#fff', fontWeight: 'bold' }}>{item.name || item.username}</Text>
                      <Text style={{ color: '#64748b', fontSize: 12 }}>@{item.handle || item.username}</Text>
                    </View>
                    {isOnline(item._id) && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#22c55e' }} />}
                  </TouchableOpacity>
                )}
                ListEmptyComponent={<Text style={{ color: '#64748b', textAlign: 'center', marginTop: 20 }}>No friends found</Text>}
              />
            )}
          </View>
        </View>
      </Modal>

      <View style={s.content}>
        {/* Search */}
        <View style={s.searchBar}>
          <MaterialIcons name="search" size={16} color="#64748b" />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search conversations & messages..."
            placeholderTextColor="#64748b"
            style={s.searchInput}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <MaterialIcons name="close" size={16} color="#64748b" />
            </TouchableOpacity>
          )}
        </View>

        {/* Removed Filter Chips to match WebApp minimal design */}

        {/* States */}
        {isLoading && <ActivityIndicator size="large" color="#3b82f6" style={{ marginTop: 40 }} />}
        {error && <Text style={s.errorText}>{error}</Text>}
        {!isLoading && !error && filtered.length === 0 && (
          <View style={s.emptyState}>
            <MaterialIcons name="chat-bubble-outline" size={40} color="#334155" />
            <Text style={s.emptyTitle}>No conversations found</Text>
            <Text style={s.emptySubtitle}>Start a new conversation to get going!</Text>
          </View>
        )}

        {/* Conversations List */}
        {!isLoading && (
          <FlatList
            data={filtered.filter(c => !(c.isGroup || c.type === 'group'))}
            keyExtractor={(item) => item._id}
            contentContainerStyle={{ paddingBottom: 20 }}
            renderItem={({ item, index }) => {
              const name = getName(item);
              const otherUser = getOtherUser(item.participants);
              const userOnline = isOnline(otherUser?._id);
              const [c1, c2] = getAvatarColors(index);
              return (
                <TouchableOpacity onPress={() => router.push(`/(tabs)/chats/${item._id}` as any)} style={s.convRow}>
                  <View style={s.convAvatarWrap}>
                    {otherUser?.avatar ? (
                      <Image source={{ uri: getFullAvatarUrl(otherUser.avatar) }} style={s.convAvatarImage} />
                    ) : (
                      <View style={[s.convAvatar, { backgroundColor: c1 }]}>
                        <Text style={s.convAvatarText}>{getInitials(name)}</Text>
                      </View>
                    )}
                    {userOnline && <View style={s.onlineDot} />}
                  </View>
                  <View style={s.convBody}>
                    <Text style={s.convName} numberOfLines={1}>{name}</Text>
                    <Text style={s.convPreview} numberOfLines={1}>
                      {item.lastMessage?.content || 'Message'}
                    </Text>
                  </View>
                  <Text style={s.convTime}>
                    {item.lastMessageAt
                      ? new Date(item.lastMessageAt).toLocaleDateString([], { day: '2-digit', month: '2-digit', year: 'numeric' })
                      : 'Just now'}
                  </Text>
                </TouchableOpacity>
              );
            }}
            ListFooterComponent={
              <View style={{ marginTop: 20 }}>
                <Text style={s.sectionHeader}>GROUP CHATS</Text>
                {filtered.filter(c => c.isGroup || c.type === 'group').map(item => (
                  <TouchableOpacity key={item._id} onPress={() => router.push(`/(tabs)/chats/${item._id}` as any)} style={s.convRow}>
                    <View style={s.convAvatarWrap}>
                      <View style={s.groupIconWrap}>
                        <MaterialIcons name="group" size={24} color="#d946ef" />
                      </View>
                    </View>
                    <View style={s.convBody}>
                      <Text style={s.convName} numberOfLines={1}>{item.name}</Text>
                      <Text style={s.convPreview} numberOfLines={1}>{item.participants?.length || 0} members</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            }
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
  headerAvatar: { width: 44, height: 44, borderRadius: 22 },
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
  convRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, gap: 16,
  },
  convAvatarWrap: { position: 'relative' },
  convAvatarImage: { width: 56, height: 56, borderRadius: 28 },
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
