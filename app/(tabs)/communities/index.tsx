import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, TextInput,
  StyleSheet, ActivityIndicator, Platform, StatusBar
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';

import { useTheme } from '../../../src/hooks/useTheme';
import { useToast } from '../../../src/context/ToastContext';
import { ModalWrapper } from '../../../src/components/ui/ModalWrapper';

const TABS = ['Discover', 'My Communities'];

export default function CommunitiesScreen() {
  const router = useRouter();
  const { isDark, colors } = useTheme();
  const { showSuccess, showError } = useToast();
  const [activeTab, setActiveTab] = useState('Discover');
  const [communities, setCommunities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [searchInputText, setSearchInputText] = useState('');
  const searchTimeout = useRef<any>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', description: '', topic: '' });
  const [creating, setCreating] = useState(false);

  const handleCreateCommunity = async () => {
    if (!createForm.name.trim()) { showError('Name is required'); return; }
    setCreating(true);
    try {
      await axiosClient.post(ENDPOINTS.COMMUNITIES.LIST, {
        name: createForm.name.trim(),
        description: createForm.description.trim(),
        topic: createForm.topic.trim()
      });
      setShowCreateModal(false);
      setCreateForm({ name: '', description: '', topic: '' });
      showSuccess('Community created!');
      fetchCommunities();
    } catch (err: any) {
      showError(err.response?.data?.message || 'Could not create community');
    } finally {
      setCreating(false);
    }
  };

  const handleSearchChange = (text: string) => {
    setSearchInputText(text);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    searchTimeout.current = setTimeout(() => {
      setSearch(text);
    }, 300);
  };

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
    // Optimistic state update
    setCommunities(prev => prev.map(c => {
      if ((c._id || c.id) === id) {
        return {
          ...c,
          isMember: !isJoined,
          joined: !isJoined,
          memberCount: Math.max(0, (c.memberCount || c.members || 0) + (isJoined ? -1 : 1))
        };
      }
      return c;
    }));

    try {
      if (isJoined) {
        await axiosClient.delete(ENDPOINTS.COMMUNITIES.LEAVE(id));
      } else {
        await axiosClient.post(ENDPOINTS.COMMUNITIES.JOIN(id));
      }
      fetchCommunities(); // Refresh list after action
    } catch (err) {
      console.error('Error toggling community membership:', err);
      fetchCommunities(); // Revert on failure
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
    <View style={[s.root, { backgroundColor: colors.bg }]}>
      <StatusBar barStyle={colors.statusBar} />
      <View style={[s.header, { backgroundColor: colors.headerBg }]}>
        <View>
          <Text style={[s.title, { color: colors.textPrimary }]}>Communities</Text>
          <Text style={[s.subtitle, { color: colors.textMuted }]}>Explore public tech & social hubs</Text>
        </View>
        <TouchableOpacity style={s.createBtn} onPress={() => setShowCreateModal(true)}>
          <MaterialIcons name="add" size={16} color="#ffffff" />
          <Text style={s.createBtnText}>Create</Text>
        </TouchableOpacity>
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

      <View style={s.content}>
        <View style={[s.searchBar, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder }]}>
          <MaterialIcons name="search" size={16} color={colors.textMuted} />
          <TextInput
            value={searchInputText}
            onChangeText={handleSearchChange}
            placeholder="Search communities..."
            placeholderTextColor={colors.textMuted}
            style={[s.searchInput, { color: colors.textPrimary }]}
          />
        </View>

        {loading ? (
          <ActivityIndicator size="large" color="#3b82f6" style={{ marginTop: 40 }} />
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item, index) => item._id || item.id || `community-${index}`}
            contentContainerStyle={{ gap: 12, paddingBottom: 100, paddingTop: 10 }}
            ListEmptyComponent={() => (
              <View style={[s.glassEmptyState, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
                <View style={s.emptyIconWrapper}>
                  <MaterialIcons name="groups" size={48} color="#3b82f6" />
                </View>
                <Text style={[s.emptyTitle, { color: colors.textPrimary }]}>No communities found</Text>
                <Text style={[s.emptySubtitle, { color: colors.textMuted }]}>Create one or search for public communities</Text>
                <TouchableOpacity style={s.emptyActionBtn} onPress={() => fetchCommunities()}>
                  <MaterialIcons name="refresh" size={16} color="#ffffff" />
                  <Text style={s.emptyActionText}>Refresh</Text>
                </TouchableOpacity>
              </View>
            )}
            renderItem={({ item }) => {
              const { icon, color } = getCategoryIcon(item.category);
              const isJoined = item.isMember || item.joined || activeTab === 'My Communities';
              
              return (
                <TouchableOpacity 
                  style={[s.communityCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}
                  onPress={() => router.push(`/(tabs)/communities/${item._id || item.id}` as any)}
                >
                  <View style={s.communityCardTop}>
                    <View style={s.communityCardLeft}>
                      <View style={[s.communityAvatar, { backgroundColor: `${color}20` }]}>
                        <MaterialIcons name={icon as any} size={24} color={color} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[s.communityName, { color: colors.textPrimary }]} numberOfLines={1}>{item.name}</Text>
                        <Text style={[s.communityMeta, { color: colors.textMuted }]}>
                          {item.memberCount || item.members || 0} Members
                          <Text style={{ color: color }}> • {item.category || 'General'}</Text>
                        </Text>
                      </View>
                    </View>
                  </View>
                  
                  {item.description && (
                    <Text style={[s.communityDesc, { color: colors.textSecondary }]} numberOfLines={2}>{item.description}</Text>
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

      <ModalWrapper
        visible={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="New Community"
        position="bottom"
      >
        <Text style={s.label}>Community Name *</Text>
        <TextInput
          style={s.modalInput}
          placeholder="e.g. React Native Devs"
          placeholderTextColor="#64748b"
          value={createForm.name}
          onChangeText={v => setCreateForm(f => ({ ...f, name: v }))}
        />
        
        <Text style={s.label}>Description</Text>
        <TextInput
          style={[s.modalInput, { height: 72, textAlignVertical: 'top' }]}
          placeholder="What is this community about?"
          placeholderTextColor="#64748b"
          multiline
          value={createForm.description}
          onChangeText={v => setCreateForm(f => ({ ...f, description: v }))}
        />
        
        <Text style={s.label}>Topic</Text>
        <TextInput
          style={s.modalInput}
          placeholder="e.g. Technology, Gaming..."
          placeholderTextColor="#64748b"
          value={createForm.topic}
          onChangeText={v => setCreateForm(f => ({ ...f, topic: v }))}
        />
        
        <TouchableOpacity
          style={[s.modalCreateBtn, creating && { opacity: 0.6 }]}
          onPress={handleCreateCommunity}
          disabled={creating}
        >
          {creating
            ? <ActivityIndicator color="#fff" />
            : <Text style={s.modalCreateBtnText}>Create Community</Text>
          }
        </TouchableOpacity>
      </ModalWrapper>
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
  glassEmptyState: {
    ...GLASS,
    borderRadius: 24,
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 40,
    gap: 12,
  },
  emptyIconWrapper: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: 'rgba(59,130,246,0.1)',
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 8,
  },
  emptyTitle: { color: '#f8fafc', fontSize: 18, fontWeight: 'bold' },
  emptySubtitle: { color: '#94a3b8', fontSize: 14, textAlign: 'center', marginBottom: 12 },
  emptyActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#3b82f6',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 16,
  },
  emptyActionText: { color: '#ffffff', fontSize: 14, fontWeight: 'bold' },
  // Modal styles
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: '#0f172a', borderTopLeftRadius: 28, borderTopRightRadius: 28,
    padding: 24, paddingBottom: Platform.OS === 'ios' ? 40 : 24,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
  },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20,
  },
  modalTitle: { color: '#ffffff', fontSize: 18, fontWeight: 'bold' },
  label: { color: '#94a3b8', fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 14 },
  modalInput: {
    backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)', borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, color: '#ffffff', fontSize: 14,
  },
  modalCreateBtn: {
    backgroundColor: '#3b82f6', borderRadius: 16, paddingVertical: 14,
    alignItems: 'center', marginTop: 24,
  },
  modalCreateBtnText: { color: '#ffffff', fontWeight: 'bold', fontSize: 16 },
});
