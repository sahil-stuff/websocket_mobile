import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, TextInput,
  ActivityIndicator, StyleSheet, Platform, StatusBar, Image, Modal, Alert
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSelector, useDispatch } from 'react-redux';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { fetchConversations, messageReceived } from '../../../src/features/chat/chatSlice';
import { fetchGroups, createGroup } from '../../../src/features/groups/groupSlice';
import { SOCKET_SERVER_URL, ENDPOINTS } from '../../../src/core/api/endpoints';
import { socketClient } from '../../../src/core/socket/socketClient';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { usePresence } from '../../../src/hooks/usePresence';

const FILTERS = ['All Messages', 'Unread', 'Groups', 'Direct'];

export default function ChatListScreen() {
  const router = useRouter();
  const dispatch = useDispatch<any>();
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
  const rawGroups = useSelector((state: any) => state.groups?.groups || state.groups);
  const groups = Array.isArray(rawGroups) ? rawGroups : (rawGroups?.groups || []);
  const currentUser = useSelector((state: any) => state.auth.user);
  const { isOnline } = usePresence();

  useEffect(() => {
    dispatch(fetchConversations());
    dispatch(fetchGroups());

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

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) return;
    setCreatingGroup(true);
    try {
      await dispatch(createGroup({ name: newGroupName.trim(), description: newGroupDesc.trim() })).unwrap();
      setShowCreateGroupModal(false);
      setNewGroupName('');
      setNewGroupDesc('');
      dispatch(fetchGroups());
      Alert.alert('Success', 'Group created successfully!');
    } catch (e: any) {
      Alert.alert('Error', e || 'Failed to create group');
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
        const name = (c.name || otherUser.name || '').toLowerCase();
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
    return getOtherUser(item.participants).name || 'Unknown User';
  };

  const getInitials = (name: string) => name ? name.substring(0, 2).toUpperCase() : 'U';

  return (
    <View style={s.root}>
      <View style={s.header}>
        <TouchableOpacity style={s.headerIconBtn} onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} activeOpacity={0.7}>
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
        <TouchableOpacity style={s.headerIconBtn} onPress={() => router.push('/(tabs)/index' as any)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} activeOpacity={0.7}>
          <Feather name="home" size={24} color="#94a3b8" />
        </TouchableOpacity>
        <TouchableOpacity style={s.headerIconBtn} onPress={openNewChat} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} activeOpacity={0.7}>
          <Feather name="edit" size={22} color="#3b82f6" />
        </TouchableOpacity>
      </View>

      {/* New Chat Modal */}
      <Modal visible={showNewChat} animationType="slide" transparent onRequestClose={() => setShowNewChat(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#0f1524', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '70%' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <Text style={{ color: '#fff', fontSize: 18, fontWeight: 'bold' }}>New Conversation</Text>
              <TouchableOpacity onPress={() => setShowNewChat(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} activeOpacity={0.7}>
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
            value={searchInputText}
            onChangeText={handleSearchChange}
            placeholder="Search conversations & messages..."
            placeholderTextColor="#64748b"
            style={s.searchInput}
          />
          {searchInputText.length > 0 && (
            <TouchableOpacity onPress={() => { setSearchInputText(''); setSearchQuery(''); }} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} activeOpacity={0.7}>
              <MaterialIcons name="close" size={16} color="#64748b" />
            </TouchableOpacity>
          )}
        </View>

        {/* Segmented Control & Create Group Button */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <View style={[s.segmentedControl, { flex: 1, marginBottom: 0 }]}>
            <TouchableOpacity 
              style={[s.segmentBtn, activeTab === 'direct' && s.segmentBtnActive]} 
              onPress={() => setActiveTab('direct')}
            >
              <Text style={[s.segmentText, activeTab === 'direct' && s.segmentTextActive]}>Messages</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={[s.segmentBtn, activeTab === 'groups' && s.segmentBtnActive]} 
              onPress={() => setActiveTab('groups')}
            >
              <Text style={[s.segmentText, activeTab === 'groups' && s.segmentTextActive]}>Groups</Text>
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
        <Modal visible={showCreateGroupModal} animationType="slide" transparent onRequestClose={() => setShowCreateGroupModal(false)}>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 20 }}>
            <View style={{ backgroundColor: '#1e293b', borderRadius: 20, padding: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <Text style={{ color: '#fff', fontSize: 18, fontWeight: 'bold' }}>Create New Group</Text>
                <TouchableOpacity onPress={() => setShowCreateGroupModal(false)}>
                  <Feather name="x" size={22} color="#94a3b8" />
                </TouchableOpacity>
              </View>
              <Text style={{ color: '#94a3b8', fontSize: 13, marginBottom: 6 }}>Group Name *</Text>
              <TextInput 
                style={{ backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 12, padding: 12, color: '#fff', fontSize: 15, marginBottom: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }}
                value={newGroupName}
                onChangeText={setNewGroupName}
                placeholder="e.g. Developers Hub"
                placeholderTextColor="#64748b"
              />
              <Text style={{ color: '#94a3b8', fontSize: 13, marginBottom: 6 }}>Description (Optional)</Text>
              <TextInput 
                style={{ backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 12, padding: 12, color: '#fff', fontSize: 15, marginBottom: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', height: 80 }}
                value={newGroupDesc}
                onChangeText={setNewGroupDesc}
                placeholder="What is this group about?"
                placeholderTextColor="#64748b"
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
            </View>
          </View>
        </Modal>

        {/* States */}
        {isLoading && <ActivityIndicator size="large" color="#3b82f6" style={{ marginTop: 40 }} />}
        {error && <Text style={s.errorText}>{error}</Text>}
        {!isLoading && !error && filtered.length === 0 && (
          <View style={s.emptyState}>
            <MaterialIcons name="chat-bubble-outline" size={40} color="#334155" />
            <Text style={s.emptyTitle}>No {activeTab} found</Text>
            <Text style={s.emptySubtitle}>Start a new conversation or create a group to get going!</Text>
          </View>
        )}

        {/* Conversations List */}
        {!isLoading && (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item._id}
            refreshing={isLoading}
            onRefresh={() => dispatch(fetchConversations())}
            contentContainerStyle={{ paddingBottom: 20 }}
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
                      router.push(`/(tabs)/chats/${item._id}` as any);
                    }
                  }} 
                  style={s.convRow}
                >
                  <View style={s.convAvatarWrap}>
                    {isGroup ? (
                       <View style={s.groupIconWrap}>
                         <MaterialIcons name="group" size={24} color="#d946ef" />
                       </View>
                    ) : otherUser?.avatar ? (
                      <Image source={{ uri: getFullAvatarUrl(otherUser.avatar) }} style={s.convAvatarImage} />
                    ) : (
                      <View style={[s.convAvatar, { backgroundColor: c1 }]}>
                        <Text style={s.convAvatarText}>{getInitials(name)}</Text>
                      </View>
                    )}
                    {!isGroup && userOnline && <View style={s.onlineDot} />}
                  </View>
                  <View style={s.convBody}>
                    <Text style={s.convName} numberOfLines={1}>{name}</Text>
                    <Text style={s.convPreview} numberOfLines={1}>
                      {isGroup ? `${item.participants?.length || 0} members` : (item.lastMessage?.content || 'Message')}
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
