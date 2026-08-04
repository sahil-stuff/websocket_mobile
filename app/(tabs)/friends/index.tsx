import React, { useState, useEffect } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, TextInput,
  ActivityIndicator, StyleSheet, SafeAreaView, Dimensions
} from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';

const TABS = ['All Friends', 'Requests', 'Suggestions'];
const { width } = Dimensions.get('window');

export default function FriendsScreen() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('All Friends');
  const [searchQuery, setSearchQuery] = useState('');
  
  const [friends, setFriends] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchData();
  }, [activeTab]);

  const fetchData = async () => {
    try {
      setLoading(true);
      if (activeTab === 'All Friends') {
        const res = await axiosClient.get(ENDPOINTS.FRIENDS.ALL);
        setFriends(res.data.data?.friends || res.data.friends || res.data.data || res.data || []);
      } else if (activeTab === 'Requests') {
        const res = await axiosClient.get(ENDPOINTS.FRIENDS.REQUESTS);
        setRequests(res.data.data?.requests || res.data.requests || res.data.data || res.data || []);
      } else {
        // Mock suggestions since it's not implemented on the backend yet
        setSuggestions([]);
      }
    } catch (err) {
      console.error('Error fetching friends data:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAction = async (endpoint: string, userId: string) => {
    try {
      await axiosClient.post(endpoint, { userId });
      fetchData(); // Refresh list
    } catch (err) {
      console.error('Action failed:', err);
    }
  };

  const handleRemove = async (userId: string) => {
    try {
      await axiosClient.delete(ENDPOINTS.FRIENDS.REMOVE(userId));
      fetchData(); // Refresh list
    } catch (err) {
      console.error('Remove failed:', err);
    }
  };

  const handleMessage = async (userId: string) => {
    try {
      // POST to individual chat to get/create room, then navigate
      const res = await axiosClient.post(ENDPOINTS.CHAT.INDIVIDUAL, { userId });
      const chatId = res.data.chatId || res.data.data?._id || res.data._id;
      if (chatId) {
        router.push(`/(tabs)/chats/${chatId}` as any);
      }
    } catch (err) {
      console.error('Could not start chat:', err);
    }
  };

  const currentList = activeTab === 'All Friends' ? friends : activeTab === 'Requests' ? requests : suggestions;
  const filteredList = currentList.filter(u => 
    (u?.name?.toLowerCase() || '').includes(searchQuery.toLowerCase()) ||
    (u?.handle?.toLowerCase() || '').includes(searchQuery.toLowerCase())
  );

  return (
    <SafeAreaView style={s.root}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
          <MaterialIcons name="arrow-back" size={24} color="#ffffff" />
        </TouchableOpacity>
        <Text style={s.title}>Friends</Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={s.searchBar}>
        <MaterialIcons name="search" size={18} color="#64748b" />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search by name or @handle..."
          placeholderTextColor="#64748b"
          style={s.searchInput}
        />
      </View>

      <View style={s.tabRow}>
        {TABS.map(tab => (
          <TouchableOpacity
            key={tab}
            onPress={() => setActiveTab(tab)}
            style={[s.tab, activeTab === tab && s.tabActive]}
          >
            <Text style={[s.tabText, activeTab === tab && s.tabTextActive]}>{tab}</Text>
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
          renderItem={({ item }) => (
            <TouchableOpacity 
              style={s.userCard}
              onPress={() => router.push(`/(tabs)/profile/${item?.handle || item?._id}` as any)}
            >
              <View style={s.avatarWrap}>
                <View style={s.avatar}>
                  <Text style={s.avatarText}>{item?.name ? item?.name?.substring(0, 2).toUpperCase() : 'U'}</Text>
                </View>
                {item?.isOnline && <View style={s.onlineDot} />}
              </View>
              
              <View style={s.userInfo}>
                <Text style={s.userName}>{item?.name}</Text>
                <Text style={s.userHandle}>@{item?.handle || item?.username}</Text>
              </View>

              <View style={s.actionsRow}>
                {activeTab === 'All Friends' && (
                  <>
                    <TouchableOpacity style={s.iconBtn} onPress={() => handleRemove(item?.handle || item?._id)}>
                      <MaterialIcons name="person-remove" size={16} color="#ef4444" />
                    </TouchableOpacity>
                    <TouchableOpacity style={s.primaryBtn} onPress={() => handleMessage(item?._id)}>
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
                  <TouchableOpacity style={s.primaryBtn} onPress={() => handleAction(ENDPOINTS.FRIENDS.REQUEST, item?._id)}>
                    <MaterialIcons name="person-add" size={14} color="#ffffff" />
                    <Text style={s.primaryBtnText}>Add</Text>
                  </TouchableOpacity>
                )}
              </View>
            </TouchableOpacity>
          )}
          ListEmptyComponent={() => (
            <View style={s.emptyBox}>
              <MaterialIcons name="people-outline" size={40} color="#334155" />
              <Text style={s.emptyText}>No {activeTab.toLowerCase()} found.</Text>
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
