import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, FlatList,
  StyleSheet, ActivityIndicator, Alert, ScrollView, Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDispatch, useSelector } from 'react-redux';
import { Feather, MaterialIcons } from '@expo/vector-icons';
import { RootState, AppDispatch } from '../../../../../src/store';
import {
  fetchGroupDetail,
  fetchGroupMembers,
  groupUpdated,
  memberRemoved,
  clearCurrentGroup,
} from '../../../../../src/features/groups/groupSlice';
import { axiosClient } from '../../../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../../../src/core/api/endpoints';

type Tab = 'general' | 'members';

export default function GroupSettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const dispatch = useDispatch<AppDispatch>();
  const router = useRouter();

  const currentUser = useSelector((s: RootState) => s.auth.user);
  const group = useSelector((s: RootState) => s.groups.currentGroup);

  const [activeTab, setActiveTab] = useState<Tab>('general');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [addEmail, setAddEmail] = useState('');
  const [adding, setAdding] = useState(false);

  // Load on mount
  useEffect(() => {
    if (!id) return;
    dispatch(fetchGroupDetail(id));
    dispatch(fetchGroupMembers(id));
  }, [id, dispatch]);

  // Sync form when group loads
  useEffect(() => {
    if (group) {
      setName(group.name || '');
      setDescription(group.description || '');
    }
  }, [group?._id]);

  const isAdmin =
    group?.admins?.includes(currentUser?._id) ||
    (group?.members || []).find(
      (m: any) => (m._id || m.userId) === currentUser?._id
    )?.role === 'admin' ||
    group?.owner === currentUser?._id ||
    group?.createdBy === currentUser?._id;

  // ─── Handlers ──────────────────────────────────────────────────────────────

  const handleSaveGeneral = async () => {
    if (!name.trim()) return Alert.alert('Error', 'Group name cannot be empty.');
    setSaving(true);
    try {
      const res = await axiosClient.patch(ENDPOINTS.GROUPS.DETAIL(id), {
        name: name.trim(),
        description: description.trim(),
      });
      const updated = res.data?.data?.group || res.data?.data || res.data;
      dispatch(groupUpdated(updated));
      Alert.alert('Saved', 'Group updated successfully.');
    } catch (e: any) {
      Alert.alert('Error', e?.response?.data?.message || 'Failed to update group');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveMember = (member: any) => {
    const userId = member._id || member.userId;
    const memberName = member.name || member.displayName || 'this member';
    Alert.alert('Remove Member', `Remove ${memberName} from the group?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive',
        onPress: async () => {
          try {
            await axiosClient.delete(ENDPOINTS.GROUPS.REMOVE_MEMBER(id, userId));
            dispatch(memberRemoved({ groupId: id, userId }));
          } catch (e: any) {
            Alert.alert('Error', e?.response?.data?.message || 'Failed to remove member');
          }
        },
      },
    ]);
  };

  const handleAddMember = async () => {
    if (!addEmail.trim()) return;
    setAdding(true);
    try {
      await axiosClient.post(ENDPOINTS.GROUPS.ADD_MEMBER(id), { email: addEmail.trim() });
      setAddEmail('');
      setShowAddMember(false);
      dispatch(fetchGroupMembers(id));
      Alert.alert('Added', 'Member added successfully.');
    } catch (e: any) {
      Alert.alert('Error', e?.response?.data?.message || 'Failed to add member');
    } finally {
      setAdding(false);
    }
  };

  const handleLeaveGroup = () => {
    Alert.alert('Leave Group', 'Are you sure you want to leave this group?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave', style: 'destructive',
        onPress: async () => {
          try {
            await axiosClient.post(ENDPOINTS.GROUPS.REMOVE_MEMBER(id, currentUser?._id || ''));
            dispatch(clearCurrentGroup());
            router.replace('/(tabs)/chats/groups' as any);
          } catch (e: any) {
            Alert.alert('Error', e?.response?.data?.message || 'Failed to leave group');
          }
        },
      },
    ]);
  };

  const handleDeleteGroup = () => {
    Alert.alert('Delete Group', 'This will permanently delete the group for everyone. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            await axiosClient.delete(ENDPOINTS.GROUPS.DETAIL(id));
            dispatch(clearCurrentGroup());
            router.replace('/(tabs)/chats/groups' as any);
          } catch (e: any) {
            Alert.alert('Error', e?.response?.data?.message || 'Failed to delete group');
          }
        },
      },
    ]);
  };

  // ─── Render ──────────────────────────────────────────────────────────────────

  if (!group) {
    return (
      <View style={[s.root, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color="#0d59f2" />
      </View>
    );
  }

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Feather name="arrow-left" size={22} color="#f1f5f9" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Group Settings</Text>
        <View style={{ width: 32 }} />
      </View>

      {/* Group avatar + name banner */}
      <View style={s.banner}>
        <View style={s.bannerAvatar}>
          <Text style={s.bannerAvatarText}>{group.name?.[0]?.toUpperCase() || 'G'}</Text>
        </View>
        <Text style={s.bannerName}>{group.name}</Text>
        <Text style={s.bannerMeta}>{group.members?.length ?? 0} members</Text>
      </View>

      {/* Tabs */}
      <View style={s.tabRow}>
        {(['general', 'members'] as Tab[]).map(tab => (
          <TouchableOpacity
            key={tab}
            style={[s.tab, activeTab === tab && s.activeTab]}
            onPress={() => setActiveTab(tab)}
          >
            <Text style={[s.tabText, activeTab === tab && s.activeTabText]}>
              {tab === 'general' ? 'General' : 'Members'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">

        {/* ── General Tab ── */}
        {activeTab === 'general' && (
          <View style={s.section}>
            <Text style={s.label}>Group Name</Text>
            <TextInput
              style={s.input}
              value={name}
              onChangeText={setName}
              placeholder="Group name"
              placeholderTextColor="#64748b"
              editable={!!isAdmin}
            />

            <Text style={[s.label, { marginTop: 16 }]}>Description</Text>
            <TextInput
              style={[s.input, { height: 90, textAlignVertical: 'top' }]}
              value={description}
              onChangeText={setDescription}
              placeholder="Describe this group…"
              placeholderTextColor="#64748b"
              multiline
              editable={!!isAdmin}
            />

            {isAdmin && (
              <TouchableOpacity style={s.saveBtn} onPress={handleSaveGeneral} disabled={saving}>
                {saving
                  ? <ActivityIndicator size="small" color="#fff" />
                  : <Text style={s.saveBtnText}>Save Changes</Text>}
              </TouchableOpacity>
            )}

            {/* Danger zone */}
            <View style={s.dangerSection}>
              <Text style={s.dangerTitle}>Danger Zone</Text>
              <TouchableOpacity style={s.leaveBtn} onPress={handleLeaveGroup}>
                <MaterialIcons name="exit-to-app" size={18} color="#f97316" />
                <Text style={s.leaveBtnText}>Leave Group</Text>
              </TouchableOpacity>
              {isAdmin && (
                <TouchableOpacity style={s.deleteBtn} onPress={handleDeleteGroup}>
                  <MaterialIcons name="delete-forever" size={18} color="#ef4444" />
                  <Text style={s.deleteBtnText}>Delete Group</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* ── Members Tab ── */}
        {activeTab === 'members' && (
          <View style={s.section}>
            {isAdmin && (
              <TouchableOpacity style={s.addMemberBtn} onPress={() => setShowAddMember(true)}>
                <Feather name="user-plus" size={16} color="#0d59f2" />
                <Text style={s.addMemberBtnText}>Add Member</Text>
              </TouchableOpacity>
            )}

            {(group.members || []).map((item: any) => {
              const memberId = item._id || item.userId;
              const isMe = memberId === currentUser?._id;
              const role = item.role || 'member';
              return (
                <View key={memberId} style={s.memberRow}>
                  <View style={s.memberAvatar}>
                    <Text style={s.memberAvatarText}>
                      {(item.name || item.displayName || '?')[0].toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.memberName}>{item.name || item.displayName || 'Unknown'}</Text>
                    <View style={s.memberMeta}>
                      <Text style={s.memberRole}>{role}</Text>
                      {item.isOnline && <View style={s.onlineDot} />}
                    </View>
                  </View>
                  {isMe && <Text style={s.youTag}>You</Text>}
                  {!isMe && isAdmin && (
                    <TouchableOpacity
                      onPress={() => handleRemoveMember(item)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Feather name="user-minus" size={18} color="#ef4444" />
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Add Member Modal */}
      <Modal visible={showAddMember} transparent animationType="slide" onRequestClose={() => setShowAddMember(false)}>
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Add Member</Text>
              <TouchableOpacity onPress={() => setShowAddMember(false)}>
                <Feather name="x" size={20} color="#94a3b8" />
              </TouchableOpacity>
            </View>
            <Text style={s.label}>User Email or Username</Text>
            <TextInput
              style={s.input}
              placeholder="user@example.com"
              placeholderTextColor="#64748b"
              value={addEmail}
              onChangeText={setAddEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <TouchableOpacity style={s.saveBtn} onPress={handleAddMember} disabled={adding}>
              {adding
                ? <ActivityIndicator size="small" color="#fff" />
                : <Text style={s.saveBtnText}>Add</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  headerTitle: { color: '#f1f5f9', fontWeight: '700', fontSize: 17 },

  banner: { alignItems: 'center', paddingVertical: 24, gap: 8 },
  bannerAvatar: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: 'rgba(13,89,242,0.2)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: 'rgba(13,89,242,0.4)',
  },
  bannerAvatarText: { color: '#0d59f2', fontWeight: '800', fontSize: 28 },
  bannerName: { color: '#f1f5f9', fontWeight: '700', fontSize: 20 },
  bannerMeta: { color: '#64748b', fontSize: 13 },

  tabRow: {
    flexDirection: 'row', borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  activeTab: { borderBottomWidth: 2, borderBottomColor: '#0d59f2' },
  tabText: { color: '#64748b', fontWeight: '600', fontSize: 14 },
  activeTabText: { color: '#0d59f2' },

  section: { padding: 16 },

  label: { color: '#94a3b8', fontSize: 12, fontWeight: '600', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: {
    backgroundColor: 'rgba(255,255,255,0.06)', color: '#f1f5f9',
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
  },
  saveBtn: {
    backgroundColor: '#0d59f2', borderRadius: 10,
    paddingVertical: 13, alignItems: 'center', marginTop: 16,
  },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },

  dangerSection: {
    marginTop: 32, borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)', paddingTop: 20, gap: 12,
  },
  dangerTitle: { color: '#64748b', fontWeight: '700', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
  leaveBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: 'rgba(249,115,22,0.1)',
    borderRadius: 10, paddingVertical: 12, paddingHorizontal: 16,
    borderWidth: 1, borderColor: 'rgba(249,115,22,0.3)',
  },
  leaveBtnText: { color: '#f97316', fontWeight: '600', fontSize: 14 },
  deleteBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: 'rgba(239,68,68,0.1)',
    borderRadius: 10, paddingVertical: 12, paddingHorizontal: 16,
    borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)',
  },
  deleteBtnText: { color: '#ef4444', fontWeight: '600', fontSize: 14 },

  // Members
  addMemberBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(13,89,242,0.1)',
    borderRadius: 10, paddingVertical: 12, paddingHorizontal: 16,
    borderWidth: 1, borderColor: 'rgba(13,89,242,0.3)',
    marginBottom: 16,
  },
  addMemberBtnText: { color: '#0d59f2', fontWeight: '600', fontSize: 14 },
  memberRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  memberAvatar: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(13,89,242,0.2)',
    alignItems: 'center', justifyContent: 'center',
  },
  memberAvatarText: { color: '#0d59f2', fontWeight: '700', fontSize: 15 },
  memberName: { color: '#f1f5f9', fontWeight: '600', fontSize: 14 },
  memberMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  memberRole: { color: '#64748b', fontSize: 12, textTransform: 'capitalize' },
  onlineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#22c55e' },
  youTag: {
    color: '#0d59f2', fontSize: 11, fontWeight: '700',
    backgroundColor: 'rgba(13,89,242,0.15)',
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6,
  },

  // Modal
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#0f172a', borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 24, gap: 12,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  modalTitle: { color: '#f1f5f9', fontWeight: '700', fontSize: 18 },
});
