import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, TextInput,
  StyleSheet, ActivityIndicator, Platform, StatusBar, Alert
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';

const TABS = ['Discover', 'My Communities'];

export default function CommunitiesScreen() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('Discover');
  const [communities, setCommunities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const fetchCommunities = useCallback(async () => {
    try {
      setLoading(true);
      const endpoint = activeTab === 'Discover' ? ENDPOINTS.COMMUNITIES.DISCOVER : ENDPOINTS.COMMUNITIES.MY;
      const res = await axiosClient.get(endpoint);
      setCommunities(res.data.data?.communities || res.data.communities || res.data.data || res.data || []);
    } catch (err) {
      console.error('Error fetching communities:', err);
      setCommunities([]);
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    fetchCommunities();
  }, [fetchCommunities]);

  const handleJoin = async (id: string, isJoined: boolean) => {
    try {
      if (isJoined) {
        await axiosClient.post(ENDPOINTS.COMMUNITIES.LEAVE(id));
      } else {
        await axiosClient.post(ENDPOINTS.COMMUNITIES.JOIN(id));
      }
      fetchCommunities(); // Refresh list after action
    } catch (err) {
      console.error('Error toggling community membership:', err);
    }
  };

  const filtered = communities.filter((c: any) =>
    (c.name || '').toLowerCase().includes(search.toLowerCase()) || 
    (c.description || '').toLowerCase().includes(search.toLowerCase())
  );

  const getCategoryIcon = (category: string) => {
    switch ((category || '').toLowerCase()) {
      case 'technology': return { icon: 'computer', color: '#3b82f6' };
      case 'gaming': return { icon: 'sports-esports', color: '#8b5cf6' };
      case 'education': return { icon: 'school', color: '#10b981' };
      case 'entertainment': return { icon: 'movie', color: '#f43f5e' };
      default: return { icon: 'people', color: '#6366f1' };
    }
  };

  return (
    <View style={s.root}>
      <View style={s.header}>
        <View>
          <Text style={s.title}>Communities</Text>
          <Text style={s.subtitle}>Explore public tech & social hubs</Text>
        </View>
        <TouchableOpacity style={s.createBtn} onPress={() => Alert.alert('Coming Soon', 'Community Creation is coming soon!')}>
          <MaterialIcons name="add" size={16} color="#ffffff" />
          <Text style={s.createBtnText}>Create</Text>
        </TouchableOpacity>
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

      <View style={s.content}>
        <View style={s.searchBar}>
          <MaterialIcons name="search" size={16} color="#64748b" />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search communities..."
            placeholderTextColor="#64748b"
            style={s.searchInput}
          />
        </View>

        {loading ? (
          <ActivityIndicator size="large" color="#3b82f6" style={{ marginTop: 40 }} />
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item._id || item.id || String(Math.random())}
            contentContainerStyle={{ gap: 12, paddingBottom: 100, paddingTop: 10 }}
            ListEmptyComponent={() => (
              <View style={s.emptyState}>
                <MaterialIcons name="groups" size={44} color="#334155" />
                <Text style={s.emptyTitle}>No communities found</Text>
                <Text style={s.emptySubtitle}>Create one or search for public communities</Text>
              </View>
            )}
            renderItem={({ item }) => {
              const { icon, color } = getCategoryIcon(item.category);
              const isJoined = item.isMember || item.joined || activeTab === 'My Communities';
              
              return (
                <TouchableOpacity 
                  style={s.communityCard}
                  onPress={() => router.push(`/(tabs)/communities/${item._id || item.id}` as any)}
                >
                  <View style={s.communityCardTop}>
                    <View style={s.communityCardLeft}>
                      <View style={[s.communityAvatar, { backgroundColor: `${color}20` }]}>
                        <MaterialIcons name={icon as any} size={24} color={color} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.communityName} numberOfLines={1}>{item.name}</Text>
                        <Text style={s.communityMeta}>
                          {item.memberCount || item.members || 0} Members
                          <Text style={{ color: color }}> • {item.category || 'General'}</Text>
                        </Text>
                      </View>
                    </View>
                  </View>
                  
                  {item.description && (
                    <Text style={s.communityDesc} numberOfLines={2}>{item.description}</Text>
                  )}

                  {activeTab === 'Discover' && (
                    <TouchableOpacity 
                      style={[s.joinBtn, isJoined && s.joinedBtn]}
                      onPress={() => handleJoin(item._id || item.id, !!isJoined)}
                    >
                      <Text style={[s.joinBtnText, isJoined && s.joinedBtnText]}>
                        {isJoined ? 'Joined' : 'Join Community'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </TouchableOpacity>
              );
            }}
          />
        )}
      </View>
    </View>
  );
}

const GLASS = {
  backgroundColor: 'rgba(15, 23, 42, 0.75)',
  borderWidth: 1,
  borderColor: 'rgba(255, 255, 255, 0.1)',
};

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingBottom: 14,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 8 : 8,
    backgroundColor: '#090d16',
  },
  title: { fontSize: 22, fontWeight: 'bold', color: '#ffffff' },
  subtitle: { fontSize: 10, color: '#64748b', marginTop: 2 },
  createBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#1d4ed8', paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 12,
  },
  createBtnText: { color: '#ffffff', fontSize: 12, fontWeight: 'bold' },
  tabRow: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 10, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, padding: 4 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10 },
  tabActive: { backgroundColor: '#1d4ed8' },
  tabText: { color: '#94a3b8', fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: '#ffffff' },
  content: { flex: 1, paddingHorizontal: 16 },
  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    ...GLASS, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10,
  },
  searchInput: { flex: 1, color: '#ffffff', fontSize: 13 },
  communityCard: { ...GLASS, borderRadius: 20, padding: 16, gap: 12 },
  communityCardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  communityCardLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  communityAvatar: {
    width: 48, height: 48, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
  },
  communityName: { color: '#ffffff', fontWeight: 'bold', fontSize: 15 },
  communityMeta: { color: '#64748b', fontSize: 11, marginTop: 4, fontWeight: '600' },
  communityDesc: { color: '#94a3b8', fontSize: 12, lineHeight: 18 },
  joinBtn: {
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12,
    backgroundColor: '#1d4ed8', alignItems: 'center', marginTop: 4,
  },
  joinedBtn: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#3b82f6' },
  joinBtnText: { color: '#ffffff', fontSize: 13, fontWeight: 'bold' },
  joinedBtnText: { color: '#60a5fa' },
  emptyState: { alignItems: 'center', marginTop: 60, gap: 8 },
  emptyTitle: { color: '#475569', fontSize: 15, fontWeight: 'bold' },
  emptySubtitle: { color: '#334155', fontSize: 12, textAlign: 'center' },
});
