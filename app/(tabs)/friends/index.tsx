import React, { useState, useEffect } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, TextInput,
  ActivityIndicator, StyleSheet, SafeAreaView, Dimensions
} from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { useDispatch, useSelector } from 'react-redux';
import { RootState, AppDispatch } from '../../../src/store';
import { 
  fetchFriends, fetchFriendRequests, fetchSuggestions, 
  sendFriendRequest, acceptFriendRequest, rejectFriendRequest 
} from '../../../src/features/friends/friendsSlice';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';
import { socketClient } from '../../../src/core/socket/socketClient';
import { usePresence } from '../../../src/hooks/usePresence';
import { useTheme } from '../../../src/hooks/useTheme';

const TABS = ['All Friends', 'Requests', 'Suggestions'];
const { width } = Dimensions.get('window');

export default function FriendsScreen() {
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { isDark, colors } = useTheme();
  const [activeTab, setActiveTab] = useState('All Friends');
  const [searchQuery, setSearchQuery] = useState('');
  
  const { friendsList, friendRequests, suggestions, loading } = useSelector((state: RootState) => state.friends);
  const { isOnline } = usePresence();

  useEffect(() => {
    fetchData();
    // Request presence data for friends
    socketClient.getSocket()?.emit('presence:friends');
  }, [activeTab]);

  const fetchData = async () => {
    if (activeTab === 'All Friends') {
      dispatch(fetchFriends());
    } else if (activeTab === 'Requests') {
      dispatch(fetchFriendRequests());
    } else {
      dispatch(fetchSuggestions());
    }
  };

  const handleAction = async (endpoint: string, userId: string) => {
    try {
      if (activeTab === 'Requests' && endpoint === ENDPOINTS.FRIENDS.ACCEPT) {
        await dispatch(acceptFriendRequest(userId)).unwrap();
      } else if (activeTab === 'Requests' && endpoint === ENDPOINTS.FRIENDS.REJECT) {
        await dispatch(rejectFriendRequest(userId)).unwrap();
      } else if (activeTab === 'Suggestions') {
        await dispatch(sendFriendRequest(userId)).unwrap();
      }
      fetchData(); // Refresh list
    } catch (err) {
      console.error('Action failed:', err);
    }
  };

  const handleRemove = async (friendHandle: string) => {
    try {
      await axiosClient.post(ENDPOINTS.FRIENDS.REMOVE, { friendHandle });
      fetchData(); // Refresh list
    } catch (err) {
      console.error('Remove failed:', err);
    }
  };

  const handleMessage = async (targetUser: any) => {
    try {
      const targetUserId = typeof targetUser === 'string' ? targetUser : (targetUser?._id || targetUser?.id);
      const targetName = typeof targetUser === 'object' ? (targetUser.name || targetUser.displayName || targetUser.username || (targetUser.handle ? `@${targetUser.handle.replace(/^@+/, '')}` : 'User')) : 'User';
      const targetAvatar = typeof targetUser === 'object' ? (targetUser.avatar?.url || targetUser.avatar || '') : '';
      const targetHandle = typeof targetUser === 'object' ? targetUser.handle : undefined;

      // POST to individual chat to get/create room, then navigate
      const res = await axiosClient.post(ENDPOINTS.CHAT.INDIVIDUAL, { 
        userId: targetUserId,
        participantHandle: targetHandle 
      });
      const chatId = res.data?.data?.chat?._id || res.data?.data?.chat?.id || res.data?.chatId || res.data?.data?._id || res.data?._id;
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
      }
    } catch (err) {
      console.error('Could not start chat:', err);
    }
  };

  const currentList = activeTab === 'All Friends' ? friendsList : activeTab === 'Requests' ? friendRequests : suggestions;
  const filteredList = currentList.filter(u => {
    const target = activeTab === 'Requests' ? (u as any).requester : u;
    return (
      (target?.name?.toLowerCase() || '').includes(searchQuery.toLowerCase()) ||
      (target?.handle?.toLowerCase() || '').includes(searchQuery.toLowerCase()) ||
      (target?.username?.toLowerCase() || '').includes(searchQuery.toLowerCase())
    );
  });

  return (
    <SafeAreaView style={[s.root, { backgroundColor: colors.bg }]}>
      <View style={[s.header, { backgroundColor: colors.headerBg, borderBottomWidth: 1, borderBottomColor: colors.headerBorder }]}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[s.title, { color: colors.textPrimary }]}>Friends</Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={[s.searchBar, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder }]}>
        <MaterialIcons name="search" size={18} color={colors.textMuted} />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search by name or @handle..."
          placeholderTextColor={colors.textMuted}
          style={[s.searchInput, { color: colors.textPrimary }]}
        />
      </View>

      <View style={[s.tabRow, { backgroundColor: colors.iconBg }]}>
        {TABS.map(tab => (
          <TouchableOpacity
            key={tab}
            onPress={() => setActiveTab(tab)}
            style={[s.tab, activeTab === tab && s.tabActive]}
          >
            <Text style={[s.tabText, { color: colors.textSecondary }, activeTab === tab && s.tabTextActive]}>{tab}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator color="#3b82f6" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={filteredList}
          keyExtractor={(item, idx) => `${item?._id || 'friend'}-${idx}`}
          contentContainerStyle={s.listContent}
          ListHeaderComponent={activeTab === 'All Friends' && filteredList.filter(f => isOnline(f._id)).length > 0 ? (
            <View style={{ marginBottom: 12 }}>
              <Text style={{ color: '#22c55e', fontSize: 12, fontWeight: 'bold', marginBottom: 8 }}>
                🟢 ONLINE NOW ({filteredList.filter(f => isOnline(f._id)).length})
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {filteredList.filter(f => isOnline(f._id)).map(f => (
                  <View key={f._id} style={{ alignItems: 'center', gap: 4 }}>
                    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#1d4ed8', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#22c55e' }}>
                      <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 14 }}>{((f as any).name || (f as any).requester?.name || 'U').substring(0, 2).toUpperCase()}</Text>
                    </View>
                    <Text style={{ color: colors.textSecondary, fontSize: 10 }} numberOfLines={1}>{((f as any).name || (f as any).requester?.name || 'User')?.split(' ')[0] || 'User'}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
          renderItem={({ item }) => {
            const target = activeTab === 'Requests' ? (item as any).requester : item;
            return (
            <TouchableOpacity 
              style={[s.userCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}
              onPress={() => router.push(`/(tabs)/profile/${target?.handle || target?._id}` as any)}
            >
              <View style={s.avatarWrap}>
                <View style={s.avatar}>
                  <Text style={s.avatarText}>{target?.name ? target?.name?.substring(0, 2).toUpperCase() : 'U'}</Text>
                </View>
                {(isOnline(target?._id) || target?.isOnline) && <View style={[s.onlineDot, { borderColor: colors.bg }]} />}
              </View>
              
              <View style={s.userInfo}>
                <Text style={[s.userName, { color: colors.textPrimary }]}>{target?.name}</Text>
                <Text style={[s.userHandle, { color: colors.textMuted }]}>@{target?.handle || target?.username}</Text>
              </View>

              <View style={s.actionsRow}>
                {activeTab === 'All Friends' && (
                  <>
                    <TouchableOpacity style={s.iconBtn} onPress={() => handleRemove(target?.handle || target?._id)}>
                      <MaterialIcons name="person-remove" size={16} color="#ef4444" />
                    </TouchableOpacity>
                    <TouchableOpacity style={s.primaryBtn} onPress={() => handleMessage(target)}>
                      <MaterialIcons name="chat" size={14} color="#ffffff" />
                      <Text style={s.primaryBtnText}>Message</Text>
                    </TouchableOpacity>
                  </>
                )}
                {activeTab === 'Requests' && (
                  <>
                    <TouchableOpacity style={s.iconBtn} onPress={() => handleAction(ENDPOINTS.FRIENDS.REJECT, item?._id)}>
                      <MaterialIcons name="close" size={16} color="#ef4444" />
                    </TouchableOpacity>
                    <TouchableOpacity style={s.primaryBtn} onPress={() => handleAction(ENDPOINTS.FRIENDS.ACCEPT, item?._id)}>
                      <Text style={s.primaryBtnText}>Accept</Text>
                    </TouchableOpacity>
                  </>
                )}
                {activeTab === 'Suggestions' && (
                  <TouchableOpacity style={s.primaryBtn} onPress={() => handleAction(ENDPOINTS.FRIENDS.REQUEST, target?._id)}>
                    <MaterialIcons name="person-add" size={14} color="#ffffff" />
                    <Text style={s.primaryBtnText}>Add</Text>
                  </TouchableOpacity>
                )}
              </View>
            </TouchableOpacity>
            );
          }}
          ListEmptyComponent={() => (
            <View style={s.emptyBox}>
              <MaterialIcons name="people-outline" size={40} color={colors.textMuted} />
              <Text style={[s.emptyText, { color: colors.textSecondary }]}>No {activeTab.toLowerCase()} found.</Text>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const GLASS = {
  backgroundColor: 'rgba(15, 23, 42, 0.75)',
  borderWidth: 1,
  borderColor: 'rgba(255, 255, 255, 0.1)',
};

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 20, fontWeight: 'bold', color: '#ffffff' },
  backBtn: { padding: 4 },
  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    ...GLASS, borderRadius: 16, marginHorizontal: 16, paddingHorizontal: 14, paddingVertical: 10,
    marginBottom: 16,
  },
  searchInput: { flex: 1, color: '#ffffff', fontSize: 13 },
  tabRow: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 16, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, padding: 4 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10 },
  tabActive: { backgroundColor: '#1d4ed8' },
  tabText: { color: '#94a3b8', fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: '#ffffff' },
  listContent: { paddingHorizontal: 16, gap: 12, paddingBottom: 40 },
  userCard: { flexDirection: 'row', alignItems: 'center', ...GLASS, borderRadius: 20, padding: 12, gap: 12 },
  avatarWrap: { position: 'relative' },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#3b82f6', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#ffffff', fontWeight: 'bold', fontSize: 16 },
  onlineDot: { position: 'absolute', bottom: 0, right: 0, width: 12, height: 12, borderRadius: 6, backgroundColor: '#22c55e', borderWidth: 2, borderColor: '#090d16' },
  userInfo: { flex: 1 },
  userName: { color: '#ffffff', fontWeight: 'bold', fontSize: 15 },
  userHandle: { color: '#64748b', fontSize: 12, marginTop: 2 },
  actionsRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  iconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(239,68,68,0.15)', alignItems: 'center', justifyContent: 'center' },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#1d4ed8', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14 },
  primaryBtnText: { color: '#ffffff', fontSize: 13, fontWeight: 'bold' },
  emptyBox: { alignItems: 'center', justifyContent: 'center', marginTop: 60, gap: 10 },
  emptyText: { color: '#475569', fontSize: 14 },
});
