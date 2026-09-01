import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, KeyboardAvoidingView,
  Platform, Alert, Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useDispatch, useSelector } from 'react-redux';
import { Feather, MaterialIcons } from '@expo/vector-icons';
import { RootState, AppDispatch } from '../../../../src/store';
import { fetchGroups, createGroup } from '../../../../src/features/groups/groupSlice';
import { axiosClient } from '../../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../../src/core/api/endpoints';

export default function GroupsScreen() {
  const dispatch = useDispatch<AppDispatch>();
  const router = useRouter();
  const { groups, isLoading } = useSelector((s: RootState) => s.groups);

  const [activeTab, setActiveTab] = useState<'my' | 'discover'>('my');
  const [discoverGroups, setDiscoverGroups] = useState<any[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    dispatch(fetchGroups());
  }, [dispatch]);

  useEffect(() => {
    if (activeTab === 'discover') loadDiscover('');
  }, [activeTab]);

  const loadDiscover = async (query: string) => {
    setDiscoverLoading(true);
    try {
      const res = await axiosClient.get(ENDPOINTS.GROUPS.DISCOVER, { params: { search: query, sortBy: 'activity' } });
      setDiscoverGroups(res.data?.data?.groups || res.data?.groups || res.data || []);
    } catch {
      setDiscoverGroups([]);
    } finally {
      setDiscoverLoading(false);
    }
  };

  const onSearchChange = (text: string) => {
    setSearchQuery(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      if (activeTab === 'discover') loadDiscover(text);
    }, 300);
  };

  const handleCreate = async () => {
    if (!newGroupName.trim()) return;
    setCreating(true);
    try {
      await dispatch(createGroup({ name: newGroupName.trim(), description: newGroupDesc.trim() })).unwrap();
      setShowCreate(false);
      setNewGroupName('');
      setNewGroupDesc('');
    } catch (e: any) {
      Alert.alert('Error', e || 'Failed to create group');
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async (groupId: string) => {
    try {
      await axiosClient.post(ENDPOINTS.GROUPS.JOIN(groupId));
      loadDiscover(searchQuery);
      dispatch(fetchGroups());
    } catch (e: any) {
      Alert.alert('Error', e?.response?.data?.message || 'Failed to join group');
    }
  };

  const filteredGroups = groups.filter(g =>
    g.name?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const renderGroup = useCallback(({ item }: { item: any }) => (
    <TouchableOpacity
      style={s.groupCard}
      activeOpacity={0.7}
      onPress={() => router.push(`/(tabs)/chats/groups/${item._id}` as any)}
    >
      <View style={s.groupAvatar}>
        <Text style={s.groupAvatarText}>{item.name?.[0]?.toUpperCase() || 'G'}</Text>
      </View>
      <View style={s.groupInfo}>
        <Text style={s.groupName} numberOfLines={1}>{item.name}</Text>
        <Text style={s.groupMeta} numberOfLines={1}>
          {item.memberCount ?? item.members?.length ?? 0} members
          {item.description ? ` · ${item.description}` : ''}
        </Text>
      </View>
      <Feather name="chevron-right" size={18} color="#64748b" />
    </TouchableOpacity>
  ), [router]);

  const renderDiscoverGroup = useCallback(({ item }: { item: any }) => (
    <View style={s.groupCard}>
      <View style={s.groupAvatar}>
        <Text style={s.groupAvatarText}>{item.name?.[0]?.toUpperCase() || 'G'}</Text>
      </View>
      <View style={s.groupInfo}>
        <Text style={s.groupName} numberOfLines={1}>{item.name}</Text>
        <Text style={s.groupMeta} numberOfLines={1}>
          {item.memberCount ?? 0} members
          {item.description ? ` · ${item.description}` : ''}
        </Text>
      </View>
      <TouchableOpacity
        style={s.joinBtn}
        onPress={() => handleJoin(item._id)}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Text style={s.joinBtnText}>Join</Text>
      </TouchableOpacity>
    </View>
  ), []);

  const EmptyState = () => (
    <View style={s.empty}>
      <MaterialIcons name="group" size={48} color="#1e3a5f" />
      <Text style={s.emptyText}>
        {activeTab === 'my' ? 'No groups yet. Create one!' : 'No groups found.'}
      </Text>
    </View>
  );

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <View style={s.header}>
        <Text style={s.title}>Groups</Text>
        <TouchableOpacity
          style={s.createBtn}
          onPress={() => setShowCreate(true)}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Feather name="plus" size={20} color="#0d59f2" />
        </TouchableOpacity>
      </View>

      <View style={s.tabRow}>
        {(['my', 'discover'] as const).map(tab => (
          <TouchableOpacity
            key={tab}
            style={[s.tab, activeTab === tab && s.activeTab]}
            onPress={() => setActiveTab(tab)}
          >
            <Text style={[s.tabText, activeTab === tab && s.activeTabText]}>
              {tab === 'my' ? 'My Groups' : 'Discover'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={s.searchRow}>
        <Feather name="search" size={16} color="#64748b" style={s.searchIcon} />
        <TextInput
          style={s.searchInput}
          placeholder="Search groups..."
          placeholderTextColor="#64748b"
          value={searchQuery}
          onChangeText={onSearchChange}
        />
      </View>

      {activeTab === 'my' ? (
        isLoading ? (
          <ActivityIndicator color="#0d59f2" style={{ marginTop: 40 }} />
        ) : (
          <FlatList
            data={filteredGroups}
            keyExtractor={item => item._id}
            renderItem={renderGroup}
            ListEmptyComponent={<EmptyState />}
            contentContainerStyle={s.list}
          />
        )
      ) : (
        discoverLoading ? (
          <ActivityIndicator color="#0d59f2" style={{ marginTop: 40 }} />
        ) : (
          <FlatList
            data={discoverGroups}
            keyExtractor={item => item._id}
            renderItem={renderDiscoverGroup}
            ListEmptyComponent={<EmptyState />}
            contentContainerStyle={s.list}
          />
        )
      )}

      {/* Create Group Modal */}
      <Modal visible={showCreate} transparent animationType="slide" onRequestClose={() => setShowCreate(false)}>
        <KeyboardAvoidingView style={s.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>New Group</Text>
            <TextInput
              style={s.modalInput}
              placeholder="Group name *"
              placeholderTextColor="#64748b"
              value={newGroupName}
              onChangeText={setNewGroupName}
            />
            <TextInput
              style={[s.modalInput, { height: 80 }]}
              placeholder="Description (optional)"
              placeholderTextColor="#64748b"
              value={newGroupDesc}
              onChangeText={setNewGroupDesc}
              multiline
            />
            <View style={s.modalActions}>
              <TouchableOpacity style={s.cancelBtn} onPress={() => setShowCreate(false)}>
                <Text style={s.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.confirmBtn} onPress={handleCreate} disabled={creating}>
                {creating
                  ? <ActivityIndicator size="small" color="#fff" />
                  : <Text style={s.confirmText}>Create</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 22, fontWeight: '700', color: '#f1f5f9' },
  createBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(13,89,242,0.15)', alignItems: 'center', justifyContent: 'center' },
  tabRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  activeTab: { borderBottomWidth: 2, borderBottomColor: '#0d59f2' },
  tabText: { color: '#64748b', fontWeight: '600', fontSize: 14 },
  activeTabText: { color: '#0d59f2' },
  searchRow: { flexDirection: 'row', alignItems: 'center', margin: 12, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 10, paddingHorizontal: 12 },
  searchIcon: { marginRight: 8 },
  searchInput: { flex: 1, color: '#f1f5f9', height: 40, fontSize: 14 },
  list: { paddingBottom: 24 },
  groupCard: { flexDirection: 'row', alignItems: 'center', padding: 12, marginHorizontal: 12, marginBottom: 8, backgroundColor: 'rgba(15,23,42,0.8)', borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)' },
  groupAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(13,89,242,0.2)', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  groupAvatarText: { color: '#0d59f2', fontWeight: '700', fontSize: 16 },
  groupInfo: { flex: 1 },
  groupName: { color: '#f1f5f9', fontWeight: '600', fontSize: 15, marginBottom: 2 },
  groupMeta: { color: '#64748b', fontSize: 12 },
  joinBtn: { backgroundColor: 'rgba(13,89,242,0.2)', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(13,89,242,0.4)' },
  joinBtnText: { color: '#0d59f2', fontWeight: '600', fontSize: 13 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingTop: 60, gap: 12 },
  emptyText: { color: '#64748b', fontSize: 14 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#0f172a', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24, gap: 12 },
  modalTitle: { color: '#f1f5f9', fontSize: 18, fontWeight: '700', marginBottom: 4 },
  modalInput: { backgroundColor: 'rgba(255,255,255,0.06)', color: '#f1f5f9', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  modalActions: { flexDirection: 'row', gap: 12, marginTop: 8 },
  cancelBtn: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.06)' },
  cancelText: { color: '#94a3b8', fontWeight: '600' },
  confirmBtn: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 10, backgroundColor: '#0d59f2' },
  confirmText: { color: '#fff', fontWeight: '700' },
});
