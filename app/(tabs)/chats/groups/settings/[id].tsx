import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, FlatList,
  StyleSheet, ActivityIndicator, Alert, ScrollView, Modal, Switch, Share,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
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

import ModalWrapper from '../../../../../src/components/ui/ModalWrapper';
import { useToast } from '../../../../../src/context/ToastContext';
import { useAlert } from '../../../../../src/context/AlertContext';
import { useUserProfileNavigation } from '../../../../../src/hooks/useUserProfileNavigation';

type GroupRole = 'owner' | 'admin' | 'moderator' | 'member';

const ROLE_HIERARCHY: Record<string, number> = {
  owner: 5,
  admin: 4,
  moderator: 3,
  member: 2,
  guest: 1,
};

const ROLE_BADGE_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  owner: { bg: 'rgba(245,158,11,0.16)', text: '#f59e0b', border: 'rgba(245,158,11,0.4)' },
  admin: { bg: 'rgba(56,189,248,0.16)', text: '#38bdf8', border: 'rgba(56,189,248,0.4)' },
  moderator: { bg: 'rgba(168,85,247,0.16)', text: '#a855f7', border: 'rgba(168,85,247,0.4)' },
  member: { bg: 'rgba(100,116,139,0.16)', text: '#94a3b8', border: 'rgba(100,116,139,0.3)' },
};

function resolveMemberId(member: any): string {
  const u = member?.user && typeof member.user === 'object' ? member.user : member;
  return String(u?._id || u?.id || u?.userId || member?._id || member?.userId || '');
}

function resolveCurrentUserRole(group: any, currentUser: any): GroupRole {
  const myId = String(currentUser?._id || currentUser?.id || '');
  if (!myId || !group) return 'member';
  const ownerId = String(group.owner?._id || group.owner || group.createdBy?._id || group.createdBy || '');
  if (ownerId && ownerId === myId) return 'owner';
  const memberEntry = (group.members || []).find((m: any) => resolveMemberId(m) === myId);
  if (memberEntry?.role && ROLE_HIERARCHY[memberEntry.role]) {
    return memberEntry.role as GroupRole;
  }
  if (Array.isArray(group.admins) && group.admins.some((a: any) => String(a?._id || a) === myId)) {
    return 'admin';
  }
  return 'member';
}

type Tab = 'general' | 'members';

export default function GroupSettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const dispatch = useDispatch<AppDispatch>();
  const router = useRouter();
  const { showSuccess, showError } = useToast();
  const { showConfirm } = useAlert();
  const { navigateToProfile } = useUserProfileNavigation();

  const currentUser = useSelector((s: RootState) => s.auth.user);
  const group = useSelector((s: RootState) => s.groups.currentGroup);

  const [activeTab, setActiveTab] = useState<Tab>('general');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [addEmail, setAddEmail] = useState('');
  const [adding, setAdding] = useState(false);
  const [friends, setFriends] = useState<any[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const searchTimeoutRef = useRef<any>(null);

  const [whoCanSendMessages, setWhoCanSendMessages] = useState<'all' | 'admins' | 'owner'>('all');
  const [whoCanAddMembers, setWhoCanAddMembers] = useState<'all' | 'admins' | 'owner'>('admins');
  const [whoCanEditInfo, setWhoCanEditInfo] = useState<'admins' | 'owner'>('admins');
  const [requireApproval, setRequireApproval] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const [invites, setInvites] = useState<any[]>([]);
  const [invitesLoading, setInvitesLoading] = useState(false);
  const [creatingInvite, setCreatingInvite] = useState(false);

  const [roleTargetMember, setRoleTargetMember] = useState<{
    userId: string;
    memberName: string;
    role: GroupRole;
    isChatMuted?: boolean;
  } | null>(null);
  const [updatingRole, setUpdatingRole] = useState(false);
  const [mutingMember, setMutingMember] = useState(false);
  const [transferringOwnership, setTransferringOwnership] = useState(false);
  const [memberFilter, setMemberFilter] = useState('');

  const fetchFriends = async () => {
    try {
      setFriendsLoading(true);
      const res = await axiosClient.get(ENDPOINTS.FRIENDS.ALL);
      const payload = res.data?.friends || res.data?.data?.friends || res.data?.data || res.data || [];
      setFriends(Array.isArray(payload) ? payload : []);
    } catch {
      // Non-fatal
    } finally {
      setFriendsLoading(false);
    }
  };

  const handleSearchUsers = (text: string) => {
    setSearchQuery(text);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (!text.trim()) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const res = await axiosClient.get(`${ENDPOINTS.USERS.SEARCH}?q=${encodeURIComponent(text.trim())}`);
        const users = res.data?.users || res.data?.data?.users || res.data?.data || res.data || [];
        setSearchResults(Array.isArray(users) ? users : []);
      } catch {
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 300);
  };

  const handleAddUserToGroup = async (userToAdd: any) => {
    const targetUserId = userToAdd._id || userToAdd.id;
    const targetHandle = userToAdd.handle;
    setAdding(true);
    try {
      await axiosClient.post(ENDPOINTS.GROUPS.ADD_MEMBER(id), { 
        userId: targetUserId, 
        handle: targetHandle 
      });
      showSuccess(`Added ${userToAdd.name || userToAdd.handle || 'user'} to group`);
      dispatch(fetchGroupMembers(id));
      dispatch(fetchGroupDetail(id));
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Failed to add member');
    } finally {
      setAdding(false);
    }
  };

  // Load on mount
  useEffect(() => {
    if (!id) return;
    dispatch(fetchGroupDetail(id));
    dispatch(fetchGroupMembers(id));
    fetchFriends();
  }, [id, dispatch]);

  // Sync form when group loads
  useEffect(() => {
    if (group) {
      setName(group.name || '');
      setDescription(group.description || '');
      setIsMuted(Boolean(
        group.isMuted ||
        group.muted ||
        (Array.isArray(group.mutedBy) && currentUser?._id && group.mutedBy.includes(currentUser._id))
      ));
      const settings = group.settings || {};
      setWhoCanSendMessages(settings.whoCanSendMessages || 'all');
      setWhoCanAddMembers(settings.whoCanAddMembers || 'admins');
      setWhoCanEditInfo(settings.whoCanEditInfo || 'admins');
      setRequireApproval(Boolean(settings.requireApproval));
    }
  }, [group?._id, group?.settings]);

  const currentUserRole = resolveCurrentUserRole(group, currentUser);
  const isOwner = currentUserRole === 'owner';
  const isAdmin = currentUserRole === 'owner' || currentUserRole === 'admin';
  const canEditInfo = whoCanEditInfo === 'owner' ? isOwner : isAdmin;
  const canAddMembers =
    whoCanAddMembers === 'all' ? true : whoCanAddMembers === 'owner' ? isOwner : isAdmin;

  const fetchInvites = useCallback(async () => {
    if (!id || !isAdmin) return;
    try {
      setInvitesLoading(true);
      const res = await axiosClient.get(ENDPOINTS.GROUPS.GET_INVITES(id));
      const list = res.data?.data?.invites || res.data?.invites || [];
      setInvites(Array.isArray(list) ? list : []);
    } catch {
      // Non-fatal if user lacks invite permissions
    } finally {
      setInvitesLoading(false);
    }
  }, [id, isAdmin]);

  useEffect(() => {
    fetchInvites();
  }, [fetchInvites]);

  const handleUpdatePermissions = async (patch: {
    whoCanSendMessages?: 'all' | 'admins' | 'owner';
    whoCanAddMembers?: 'all' | 'admins' | 'owner';
    whoCanEditInfo?: 'admins' | 'owner';
    requireApproval?: boolean;
  }) => {
    if (!id || !isAdmin) return;
    const prev = { whoCanSendMessages, whoCanAddMembers, whoCanEditInfo, requireApproval };
    if (patch.whoCanSendMessages !== undefined) setWhoCanSendMessages(patch.whoCanSendMessages);
    if (patch.whoCanAddMembers !== undefined) setWhoCanAddMembers(patch.whoCanAddMembers);
    if (patch.whoCanEditInfo !== undefined) setWhoCanEditInfo(patch.whoCanEditInfo);
    if (patch.requireApproval !== undefined) setRequireApproval(patch.requireApproval);

    setSavingSettings(true);
    try {
      const res = await axiosClient.patch(ENDPOINTS.GROUPS.SETTINGS(id), patch);
      const updatedSettings = res.data?.data?.group || res.data?.data || res.data;
      dispatch(groupUpdated({ _id: id, settings: { ...(group?.settings || {}), ...updatedSettings, ...patch } }));
      showSuccess('Permissions updated');
    } catch (e: any) {
      setWhoCanSendMessages(prev.whoCanSendMessages);
      setWhoCanAddMembers(prev.whoCanAddMembers);
      setWhoCanEditInfo(prev.whoCanEditInfo);
      setRequireApproval(prev.requireApproval);
      showError(e?.response?.data?.message || 'Failed to update permissions');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateInvite = async () => {
    if (!id) return;
    setCreatingInvite(true);
    try {
      const res = await axiosClient.post(ENDPOINTS.GROUPS.CREATE_INVITE(id), {});
      const created = res.data?.data?.invite || res.data?.invite;
      if (created) {
        setInvites((prev) => [created, ...prev]);
      } else {
        await fetchInvites();
      }
      showSuccess('Invite code created');
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Failed to create invite');
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleCopyInvite = async (code: string) => {
    await Clipboard.setStringAsync(code);
    showSuccess(`Copied invite code: ${code}`);
  };

  const handleShareInvite = async (invite: any) => {
    try {
      await Share.share({
        message: `Join "${group?.name || 'our group'}" using invite code: ${invite.code}`,
      });
    } catch {
      // User cancelled share
    }
  };

  const handleRevokeInvite = (inviteId: string, code: string) => {
    showConfirm({
      title: 'Revoke Invite',
      message: `Revoke invite code ${code}? Anyone with this code will no longer be able to join.`,
      confirmText: 'Revoke',
      isDestructive: true,
      onConfirm: async () => {
        try {
          await axiosClient.delete(ENDPOINTS.GROUPS.REVOKE_INVITE(id, inviteId));
          setInvites((prev) => prev.filter((inv) => inv._id !== inviteId));
          showSuccess('Invite revoked');
        } catch (e: any) {
          showError(e?.response?.data?.message || 'Failed to revoke invite');
        }
      },
    });
  };

  const handleChangeMemberRole = async (targetUserId: string, nextRole: 'admin' | 'moderator' | 'member') => {
    if (!id || !targetUserId) return;
    setUpdatingRole(true);
    try {
      await axiosClient.patch(`/groups/${id}/members/${targetUserId}/role`, { role: nextRole });
      setRoleTargetMember(null);
      dispatch(fetchGroupMembers(id));
      dispatch(fetchGroupDetail(id));
      showSuccess(`Updated role to ${nextRole}`);
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Failed to update role');
    } finally {
      setUpdatingRole(false);
    }
  };

  const handleToggleMemberMute = async (targetUserId: string, currentlyMuted: boolean) => {
    if (!id || !targetUserId) return;
    setMutingMember(true);
    try {
      await axiosClient.post(`/groups/${id}/members/${targetUserId}/mute`, { muted: !currentlyMuted });
      setRoleTargetMember((prev) => (prev ? { ...prev, isChatMuted: !currentlyMuted } : null));
      dispatch(fetchGroupMembers(id));
      dispatch(fetchGroupDetail(id));
      showSuccess(currentlyMuted ? 'Member unmuted in chat' : 'Member muted in chat');
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Failed to update mute status');
    } finally {
      setMutingMember(false);
    }
  };

  const handleTransferOwnership = (targetUserId: string, memberName: string) => {
    if (!id || !targetUserId) return;
    showConfirm({
      title: 'Transfer Ownership',
      message: `Transfer group ownership to ${memberName}? You will become an Admin.`,
      confirmText: 'Transfer',
      isDestructive: true,
      onConfirm: async () => {
        setTransferringOwnership(true);
        try {
          await axiosClient.post(`/groups/${id}/transfer-ownership`, { newOwnerId: targetUserId });
          setRoleTargetMember(null);
          dispatch(fetchGroupDetail(id));
          dispatch(fetchGroupMembers(id));
          showSuccess(`Ownership transferred to ${memberName}`);
        } catch (e: any) {
          showError(e?.response?.data?.message || 'Failed to transfer ownership');
        } finally {
          setTransferringOwnership(false);
        }
      },
    });
  };

  // ─── Handlers ──────────────────────────────────────────────────────────────

  const handleSaveGeneral = async () => {
    if (!name.trim()) return showError('Group name cannot be empty.');
    setSaving(true);
    try {
      const res = await axiosClient.patch(ENDPOINTS.GROUPS.DETAIL(id), {
        name: name.trim(),
        description: description.trim(),
      });
      const updated = res.data?.data?.group || res.data?.data || res.data;
      dispatch(groupUpdated(updated));
      showSuccess('Group updated successfully.');
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Failed to update group');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveMember = (item: any) => {
    const memberUser = item?.user && typeof item.user === 'object' ? item.user : item;
    const userId = memberUser?._id || memberUser?.id || memberUser?.userId || item?._id;
    const memberName = memberUser?.name || memberUser?.displayName || item?.name || item?.displayName || 'this member';
    showConfirm({
      title: 'Remove Member',
      message: `Remove ${memberName} from the group?`,
      confirmText: 'Remove',
      isDestructive: true,
      onConfirm: async () => {
        try {
          await axiosClient.delete(ENDPOINTS.GROUPS.REMOVE_MEMBER(id, userId));
          dispatch(memberRemoved({ groupId: id, userId }));
          showSuccess('Member removed');
        } catch (e: any) {
          showError(e?.response?.data?.message || 'Failed to remove member');
        }
      },
    });
  };

  const handleAddMember = async () => {
    if (!addEmail.trim()) return showError('Please enter a username or handle.');
    setAdding(true);
    try {
      const cleanHandle = addEmail.trim().replace(/^@+/, '');
      await axiosClient.post(ENDPOINTS.GROUPS.ADD_MEMBER(id), { handle: cleanHandle });
      setAddEmail('');
      setShowAddMember(false);
      dispatch(fetchGroupMembers(id));
      dispatch(fetchGroupDetail(id));
      showSuccess('Member added successfully.');
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Failed to add member');
    } finally {
      setAdding(false);
    }
  };

  const handleLeaveGroup = () => {
    showConfirm({
      title: 'Leave Group',
      message: 'Are you sure you want to leave this group?',
      confirmText: 'Leave',
      isDestructive: true,
      onConfirm: async () => {
        try {
          await axiosClient.delete(ENDPOINTS.GROUPS.REMOVE_MEMBER(id, currentUser?._id || ''));
          dispatch(clearCurrentGroup());
          router.replace('/(tabs)/chats/groups' as any);
        } catch (e: any) {
          showError(e?.response?.data?.message || 'Failed to leave group');
        }
      },
    });
  };

  const handleDeleteGroup = () => {
    showConfirm({
      title: 'End / Delete Group',
      message: 'This will permanently end and delete the group for all members. This cannot be undone.',
      confirmText: 'End Group',
      isDestructive: true,
      onConfirm: async () => {
        try {
          await axiosClient.post(ENDPOINTS.GROUPS.END(id));
          dispatch(clearCurrentGroup());
          router.replace('/(tabs)/chats/groups' as any);
        } catch (e: any) {
          showError(e?.response?.data?.message || 'Failed to end group');
        }
      },
    });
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
              editable={!!canEditInfo}
            />

            <Text style={[s.label, { marginTop: 16 }]}>Description</Text>
            <TextInput
              style={[s.input, { height: 90, textAlignVertical: 'top' }]}
              value={description}
              onChangeText={setDescription}
              placeholder="Describe this group…"
              placeholderTextColor="#64748b"
              multiline
              editable={!!canEditInfo}
            />

            {canEditInfo && (
              <TouchableOpacity style={s.saveBtn} onPress={handleSaveGeneral} disabled={saving}>
                {saving
                  ? <ActivityIndicator size="small" color="#fff" />
                  : <Text style={s.saveBtnText}>Save Changes</Text>}
              </TouchableOpacity>
            )}

            {/* Messaging Card */}
            <View style={s.panelCard}>
              <View style={s.panelHeader}>
                <Text style={s.panelTitle}>Messaging</Text>
                {savingSettings && <ActivityIndicator size="small" color="#0d59f2" />}
              </View>

              {isAdmin && (
                <>
                  <Text style={s.permLabel}>Who Can Send Messages</Text>
                  <View style={s.optionRow}>
                    {([
                      { value: 'all', label: 'All Members' },
                      { value: 'admins', label: 'Admins Only' },
                      { value: 'owner', label: 'Owner Only' },
                    ] as const).map((opt) => (
                      <TouchableOpacity
                        key={opt.value}
                        style={[s.optionChip, whoCanSendMessages === opt.value && s.optionChipActive]}
                        onPress={() => handleUpdatePermissions({ whoCanSendMessages: opt.value })}
                        disabled={savingSettings}
                      >
                        <Text style={[s.optionChipText, whoCanSendMessages === opt.value && s.optionChipTextActive]}>
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}

              <TouchableOpacity
                style={[s.leaveBtn, { marginTop: isAdmin ? 14 : 4, borderColor: 'rgba(56,189,248,0.3)' }]}
                onPress={async () => {
                  try {
                    if (isMuted) {
                      await axiosClient.delete(`/groups/${id}/mute`);
                      setIsMuted(false);
                      showSuccess('Group notifications unmuted');
                    } else {
                      await axiosClient.post(`/groups/${id}/mute`);
                      setIsMuted(true);
                      showSuccess('Group notifications muted');
                    }
                  } catch {
                    showError(isMuted ? 'Failed to unmute group' : 'Failed to mute group');
                  }
                }}
              >
                <Feather name={isMuted ? 'bell' : 'bell-off'} size={18} color="#38bdf8" />
                <Text style={[s.leaveBtnText, { color: '#38bdf8' }]}>
                  {isMuted ? 'Unmute Group Notifications' : 'Mute Group Notifications'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Membership Card (Owner / Admin only) */}
            {isAdmin && (
              <View style={s.panelCard}>
                <View style={s.panelHeader}>
                  <Text style={s.panelTitle}>Membership</Text>
                  {savingSettings && <ActivityIndicator size="small" color="#0d59f2" />}
                </View>

                <Text style={s.permLabel}>Who Can Add Members</Text>
                <View style={s.optionRow}>
                  {([
                    { value: 'all', label: 'All Members' },
                    { value: 'admins', label: 'Admins Only' },
                    { value: 'owner', label: 'Owner Only' },
                  ] as const).map((opt) => (
                    <TouchableOpacity
                      key={opt.value}
                      style={[s.optionChip, whoCanAddMembers === opt.value && s.optionChipActive]}
                      onPress={() => handleUpdatePermissions({ whoCanAddMembers: opt.value })}
                      disabled={savingSettings}
                    >
                      <Text style={[s.optionChipText, whoCanAddMembers === opt.value && s.optionChipTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={s.permLabel}>Who Can Edit Info</Text>
                <View style={s.optionRow}>
                  {([
                    { value: 'admins', label: 'Admins Only' },
                    { value: 'owner', label: 'Owner Only' },
                  ] as const).map((opt) => (
                    <TouchableOpacity
                      key={opt.value}
                      style={[s.optionChip, whoCanEditInfo === opt.value && s.optionChipActive]}
                      onPress={() => handleUpdatePermissions({ whoCanEditInfo: opt.value })}
                      disabled={savingSettings}
                    >
                      <Text style={[s.optionChipText, whoCanEditInfo === opt.value && s.optionChipTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <View style={s.switchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.switchTitle}>Require Approval</Text>
                    <Text style={s.switchSubtitle}>Admins must approve new members joining via invite</Text>
                  </View>
                  <Switch
                    value={requireApproval}
                    onValueChange={(val) => handleUpdatePermissions({ requireApproval: val })}
                    disabled={savingSettings}
                    trackColor={{ false: '#334155', true: '#0d59f2' }}
                    thumbColor="#f8fafc"
                  />
                </View>
              </View>
            )}

            {/* Invites Card */}
            {(isAdmin || Boolean(group.uniqueCode)) && (
              <View style={s.panelCard}>
                <View style={s.panelHeader}>
                  <Text style={s.panelTitle}>Invites</Text>
                  {isAdmin && (
                    <TouchableOpacity
                      style={s.createInviteBtn}
                      onPress={handleCreateInvite}
                      disabled={creatingInvite}
                    >
                      {creatingInvite ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <>
                          <Feather name="plus" size={14} color="#fff" />
                          <Text style={s.createInviteBtnText}>New Code</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  )}
                </View>

                {Boolean(group.uniqueCode) && (
                  <View style={{ marginBottom: isAdmin ? 12 : 0, padding: 12, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View>
                      <Text style={s.label}>Group Invite Code</Text>
                      <Text style={{ color: '#38bdf8', fontWeight: '700', fontSize: 16, marginTop: 4 }}>{group.uniqueCode}</Text>
                    </View>
                    <TouchableOpacity onPress={() => handleCopyInvite(group.uniqueCode)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                      <Feather name="copy" size={18} color="#38bdf8" />
                    </TouchableOpacity>
                  </View>
                )}

                {isAdmin && (
                  invitesLoading ? (
                    <ActivityIndicator size="small" color="#0d59f2" style={{ marginVertical: 12 }} />
                  ) : invites.length === 0 ? (
                    <Text style={s.emptyInvitesText}>No active invite codes. Tap "New Code" to generate one.</Text>
                  ) : (
                    invites.map((inv, idx) => (
                      <View key={inv._id || inv.code || `invite-${idx}`} style={s.inviteRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={s.inviteCode}>{inv.code}</Text>
                          <Text style={s.inviteMeta}>
                            Uses: {inv.usesCount ?? 0}
                            {inv.maxUses > 0 ? ` / ${inv.maxUses}` : ' (unlimited)'}
                          </Text>
                        </View>
                        <View style={s.inviteActions}>
                          <TouchableOpacity
                            style={s.inviteActionBtn}
                            onPress={() => handleCopyInvite(inv.code)}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          >
                            <Feather name="copy" size={16} color="#38bdf8" />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={s.inviteActionBtn}
                            onPress={() => handleShareInvite(inv)}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          >
                            <Feather name="share-2" size={16} color="#a855f7" />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={s.inviteActionBtn}
                            onPress={() => handleRevokeInvite(inv._id, inv.code)}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          >
                            <Feather name="trash-2" size={16} color="#ef4444" />
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))
                  )
                )}
              </View>
            )}

            {/* Danger zone */}
            <View style={s.dangerSection}>
              <Text style={s.dangerTitle}>Danger Zone</Text>
              <TouchableOpacity style={s.leaveBtn} onPress={handleLeaveGroup}>
                <MaterialIcons name="exit-to-app" size={18} color="#f97316" />
                <Text style={s.leaveBtnText}>Leave Group</Text>
              </TouchableOpacity>
              {isOwner && (
                <TouchableOpacity style={s.deleteBtn} onPress={handleDeleteGroup}>
                  <MaterialIcons name="delete-forever" size={18} color="#ef4444" />
                  <Text style={s.deleteBtnText}>End / Delete Group</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* ── Members Tab ── */}
        {activeTab === 'members' && (
          <View style={s.section}>
            {canAddMembers && (
              <TouchableOpacity style={s.addMemberBtn} onPress={() => setShowAddMember(true)}>
                <Feather name="user-plus" size={16} color="#0d59f2" />
                <Text style={s.addMemberBtnText}>Add Member</Text>
              </TouchableOpacity>
            )}

            <View style={s.memberSearchWrap}>
              <Feather name="search" size={16} color="#64748b" />
              <TextInput
                style={s.memberSearchInput}
                placeholder="Filter members by name, handle, or role..."
                placeholderTextColor="#64748b"
                value={memberFilter}
                onChangeText={setMemberFilter}
                autoCapitalize="none"
              />
              {memberFilter.length > 0 && (
                <TouchableOpacity onPress={() => setMemberFilter('')} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                  <Feather name="x" size={16} color="#94a3b8" />
                </TouchableOpacity>
              )}
            </View>

            {(group.members || [])
              .filter((item: any) => {
                const q = memberFilter.trim().toLowerCase();
                if (!q) return true;
                const memberUser = item?.user && typeof item.user === 'object' ? item.user : item;
                const mName = String(memberUser?.name || memberUser?.displayName || item?.name || '').toLowerCase();
                const mHandle = String(memberUser?.handle || memberUser?.username || item?.username || '').toLowerCase();
                const mRole = String(item?.role || memberUser?.role || 'member').toLowerCase();
                return mName.includes(q) || mHandle.includes(q) || mRole.includes(q);
              })
              .map((item: any, idx: number) => {
              const memberUser = item?.user && typeof item.user === 'object' ? item.user : item;
              const userId = resolveMemberId(item);
              const memberName = memberUser?.name || memberUser?.displayName || memberUser?.username || (memberUser?.handle ? `@${memberUser.handle.replace(/^@+/, '')}` : '') || item?.name || item?.displayName || item?.username || 'Member';
              const isMe = Boolean(
                currentUser?._id && userId && (userId === currentUser?._id || userId === currentUser?.id)
              ) || Boolean(
                currentUser?.handle && memberUser?.handle &&
                String(memberUser.handle).replace(/^@+/, '').toLowerCase() === String(currentUser.handle).replace(/^@+/, '').toLowerCase()
              );
              const ownerId = String(group.owner?._id || group.owner || group.createdBy?._id || group.createdBy || '');
              const rawRole = ownerId && userId === ownerId ? 'owner' : (item.role || memberUser?.role || 'member');
              const role = (ROLE_BADGE_COLORS[rawRole] ? rawRole : 'member') as GroupRole;
              const badgeStyle = ROLE_BADGE_COLORS[role];
              const isOnline = item.isOnline ?? memberUser?.isOnline;
              const isChatMuted = Boolean(item.isChatMuted ?? memberUser?.isChatMuted);
              const rowKey = item._id ? `${item._id}-${idx}` : (userId || `member-${idx}`);

              const canManageTarget =
                !isMe &&
                role !== 'owner' &&
                (ROLE_HIERARCHY[currentUserRole] || 0) > (ROLE_HIERARCHY[role] || 0);

              return (
                <View key={rowKey} style={s.memberRow}>
                  <TouchableOpacity
                    style={s.memberInfoTouchable}
                    activeOpacity={0.7}
                    onPress={() => navigateToProfile(memberUser)}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel={`View ${memberName}'s profile`}
                  >
                    <View style={s.memberAvatar}>
                      <Text style={s.memberAvatarText}>
                        {(memberName || '?')[0].toUpperCase()}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.memberName}>{memberName}</Text>
                      <View style={s.memberMeta}>
                        <View style={[s.roleBadge, { backgroundColor: badgeStyle.bg, borderColor: badgeStyle.border }]}>
                          <Text style={[s.roleBadgeText, { color: badgeStyle.text }]}>{role}</Text>
                        </View>
                        {isChatMuted && (
                          <View style={[s.roleBadge, { backgroundColor: 'rgba(239,68,68,0.14)', borderColor: 'rgba(239,68,68,0.35)' }]}>
                            <Text style={[s.roleBadgeText, { color: '#ef4444' }]}>Muted</Text>
                          </View>
                        )}
                        {isOnline && <View style={s.onlineDot} />}
                      </View>
                    </View>
                  </TouchableOpacity>
                  {isMe && <Text style={s.youTag}>You</Text>}
                  {canManageTarget && (isAdmin || currentUserRole === 'moderator') && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <TouchableOpacity
                        onPress={() => setRoleTargetMember({ userId, memberName, role, isChatMuted })}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        accessible={true}
                        accessibilityRole="button"
                        accessibilityLabel={`Manage ${memberName}`}
                      >
                        <Feather name="shield" size={17} color={badgeStyle.text} />
                      </TouchableOpacity>
                      {isAdmin && (
                        <TouchableOpacity
                          onPress={() => handleRemoveMember(item)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessible={true}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${memberName}`}
                        >
                          <Feather name="user-minus" size={18} color="#ef4444" />
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Member Actions / Role Picker Modal */}
      <ModalWrapper
        visible={!!roleTargetMember}
        title={`Manage Member: ${roleTargetMember?.memberName || ''}`}
        onClose={() => !updatingRole && !mutingMember && !transferringOwnership && setRoleTargetMember(null)}
      >
        <Text style={{ color: '#94a3b8', fontSize: 13, marginBottom: 14 }}>
          Current role: <Text style={{ color: '#f1f5f9', fontWeight: '700', textTransform: 'capitalize' }}>{roleTargetMember?.role}</Text>
        </Text>
        <View style={{ gap: 10 }}>
          {isAdmin && (['admin', 'moderator', 'member'] as const)
            .filter((r) => isOwner || r !== 'admin')
            .map((targetRole) => {
              const isSelected = roleTargetMember?.role === targetRole;
              const badge = ROLE_BADGE_COLORS[targetRole];
              return (
                <TouchableOpacity
                  key={targetRole}
                  style={[
                    s.roleOptionBtn,
                    isSelected && { borderColor: badge.text, backgroundColor: badge.bg },
                  ]}
                  disabled={updatingRole || isSelected}
                  onPress={() => roleTargetMember && handleChangeMemberRole(roleTargetMember.userId, targetRole)}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Feather name="shield" size={16} color={badge.text} />
                    <Text style={{ color: '#f1f5f9', fontWeight: '600', fontSize: 15, textTransform: 'capitalize' }}>
                      {targetRole}
                    </Text>
                  </View>
                  {isSelected && <Text style={{ color: badge.text, fontSize: 12, fontWeight: '700' }}>Current</Text>}
                </TouchableOpacity>
              );
            })}

          {roleTargetMember && (
            <TouchableOpacity
              style={[s.roleOptionBtn, { borderColor: 'rgba(249,115,22,0.35)', marginTop: 4 }]}
              disabled={mutingMember}
              onPress={() => handleToggleMemberMute(roleTargetMember.userId, Boolean(roleTargetMember.isChatMuted))}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Feather name={roleTargetMember.isChatMuted ? 'volume-2' : 'volume-x'} size={16} color="#f97316" />
                <Text style={{ color: '#f97316', fontWeight: '600', fontSize: 15 }}>
                  {roleTargetMember.isChatMuted ? 'Unmute Member in Chat' : 'Mute Member in Chat'}
                </Text>
              </View>
              {mutingMember && <ActivityIndicator size="small" color="#f97316" />}
            </TouchableOpacity>
          )}

          {isOwner && roleTargetMember?.role === 'admin' && (
            <TouchableOpacity
              style={[s.roleOptionBtn, { borderColor: 'rgba(245,158,11,0.45)', backgroundColor: 'rgba(245,158,11,0.08)' }]}
              disabled={transferringOwnership}
              onPress={() => handleTransferOwnership(roleTargetMember.userId, roleTargetMember.memberName)}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Feather name="award" size={16} color="#f59e0b" />
                <Text style={{ color: '#f59e0b', fontWeight: '700', fontSize: 15 }}>
                  Transfer Ownership
                </Text>
              </View>
              {transferringOwnership && <ActivityIndicator size="small" color="#f59e0b" />}
            </TouchableOpacity>
          )}
        </View>
      </ModalWrapper>

      {/* Add Member Modal */}
      <ModalWrapper visible={showAddMember} title="Add Member" onClose={() => setShowAddMember(false)}>
        {/* Username Search Bar */}
        <Text style={[s.label, { marginBottom: 6 }]}>Search by Username</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#1e293b', borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: '#334155', marginBottom: 12 }}>
          <Feather name="search" size={16} color="#64748b" style={{ marginRight: 8 }} />
          <TextInput
            style={{ flex: 1, color: '#f1f5f9', paddingVertical: 10, fontSize: 14 }}
            placeholder="Search username or name..."
            placeholderTextColor="#64748b"
            value={searchQuery}
            onChangeText={handleSearchUsers}
            autoCapitalize="none"
          />
          {isSearching && <ActivityIndicator size="small" color="#3b82f6" />}
        </View>

        {/* Search Results */}
        {searchQuery.trim().length > 0 && (
          <View style={{ marginBottom: 16 }}>
            <Text style={[s.label, { fontSize: 12, textTransform: 'uppercase', marginBottom: 8 }]}>Search Results</Text>
            {searchResults.length === 0 && !isSearching ? (
              <Text style={{ color: '#64748b', fontSize: 13, fontStyle: 'italic', paddingVertical: 8 }}>No users found matching "{searchQuery}"</Text>
            ) : (
              <ScrollView style={{ maxHeight: 160 }} nestedScrollEnabled>
                {searchResults.map((user, idx) => {
                  const uid = user._id || user.id;
                  const existingMemberIds = new Set(
                    (group?.members || []).map((m: any) => {
                      const u = m?.user && typeof m.user === 'object' ? m.user : m;
                      return u?._id || u?.id || u?.userId || m?._id || m?.userId;
                    })
                  );
                  const isAlreadyMember = existingMemberIds.has(uid);
                  return (
                    <View key={`search-res-${uid}-${idx}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' }}>
                          <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 14 }}>{(user.name || user.handle || 'U').substring(0, 2).toUpperCase()}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: '#f1f5f9', fontWeight: '600', fontSize: 14 }} numberOfLines={1}>{user.name || user.displayName || user.handle}</Text>
                          <Text style={{ color: '#64748b', fontSize: 12 }}>@{user.handle || 'user'}</Text>
                        </View>
                      </View>
                      <TouchableOpacity
                        style={{ backgroundColor: isAlreadyMember ? '#334155' : '#3b82f6', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}
                        onPress={() => !isAlreadyMember && handleAddUserToGroup(user)}
                        disabled={adding || isAlreadyMember}
                      >
                        <Text style={{ color: isAlreadyMember ? '#94a3b8' : '#fff', fontWeight: '600', fontSize: 12 }}>
                          {isAlreadyMember ? 'Member' : 'Add'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </ScrollView>
            )}
          </View>
        )}

        {/* Suggested Friends Section */}
        <View style={{ marginBottom: 16 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <Text style={[s.label, { fontSize: 12, textTransform: 'uppercase', marginBottom: 0 }]}>Suggested Friends</Text>
            <Text style={{ color: '#64748b', fontSize: 12 }}>
              {(() => {
                const existingMemberIds = new Set(
                  (group?.members || []).map((m: any) => {
                    const u = m?.user && typeof m.user === 'object' ? m.user : m;
                    return u?._id || u?.id || u?.userId || m?._id || m?.userId;
                  })
                );
                return friends.filter((f: any) => !existingMemberIds.has(f._id || f.id)).length;
              })()} available
            </Text>
          </View>
          {friendsLoading ? (
            <ActivityIndicator size="small" color="#3b82f6" style={{ marginVertical: 10 }} />
          ) : (() => {
            const existingMemberIds = new Set(
              (group?.members || []).map((m: any) => {
                const u = m?.user && typeof m.user === 'object' ? m.user : m;
                return u?._id || u?.id || u?.userId || m?._id || m?.userId;
              })
            );
            const suggestedFriends = friends.filter((f: any) => !existingMemberIds.has(f._id || f.id));
            if (suggestedFriends.length === 0) {
              return (
                <Text style={{ color: '#64748b', fontSize: 13, fontStyle: 'italic', paddingVertical: 8 }}>
                  {friends.length === 0 ? 'No friends found.' : 'All your friends are already in this group.'}
                </Text>
              );
            }
            return (
              <ScrollView style={{ maxHeight: 160 }} nestedScrollEnabled>
                {suggestedFriends.map((friend, idx) => {
                  const fid = friend._id || friend.id;
                  return (
                    <View key={`friend-item-${fid}-${idx}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#6366f1', justifyContent: 'center', alignItems: 'center' }}>
                          <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 14 }}>{(friend.name || friend.handle || 'F').substring(0, 2).toUpperCase()}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: '#f1f5f9', fontWeight: '600', fontSize: 14 }} numberOfLines={1}>{friend.name || friend.displayName || friend.handle}</Text>
                          <Text style={{ color: '#64748b', fontSize: 12 }}>@{friend.handle || 'friend'}</Text>
                        </View>
                      </View>
                      <TouchableOpacity
                        style={{ backgroundColor: '#3b82f6', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}
                        onPress={() => handleAddUserToGroup(friend)}
                        disabled={adding}
                      >
                        <Text style={{ color: '#fff', fontWeight: '600', fontSize: 12 }}>Add</Text>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </ScrollView>
            );
          })()}
        </View>

        {/* Fallback Manual Username / Handle Input */}
        <Text style={[s.label, { fontSize: 12, textTransform: 'uppercase', marginBottom: 6 }]}>Or Add by Exact Handle</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            style={[s.input, { flex: 1, marginBottom: 0 }]}
            placeholder="@username or handle"
            placeholderTextColor="#64748b"
            value={addEmail}
            onChangeText={setAddEmail}
            autoCapitalize="none"
          />
          <TouchableOpacity 
            style={[s.saveBtn, { width: 80, alignItems: 'center', justifyContent: 'center', paddingVertical: 10 }]} 
            onPress={handleAddMember} 
            disabled={adding || !addEmail.trim()}
          >
            {adding
              ? <ActivityIndicator size="small" color="#fff" />
              : <Text style={s.saveBtnText}>Add</Text>}
          </TouchableOpacity>
        </View>
      </ModalWrapper>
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
  memberInfoTouchable: {
    flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1,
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

  panelCard: {
    marginTop: 20,
    padding: 16,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  panelTitle: {
    color: '#f1f5f9',
    fontSize: 15,
    fontWeight: '700',
  },
  permLabel: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 10,
    marginBottom: 8,
  },
  optionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  optionChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  optionChipActive: {
    backgroundColor: 'rgba(13,89,242,0.2)',
    borderColor: '#0d59f2',
  },
  optionChipText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '600',
  },
  optionChipTextActive: {
    color: '#60a5fa',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    gap: 12,
  },
  switchTitle: {
    color: '#f1f5f9',
    fontSize: 14,
    fontWeight: '600',
  },
  switchSubtitle: {
    color: '#64748b',
    fontSize: 12,
    marginTop: 2,
  },
  createInviteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0d59f2',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  createInviteBtnText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  emptyInvitesText: {
    color: '#64748b',
    fontSize: 13,
    fontStyle: 'italic',
  },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
    gap: 10,
  },
  inviteCode: {
    color: '#38bdf8',
    fontWeight: '700',
    fontSize: 15,
    letterSpacing: 0.5,
  },
  inviteMeta: {
    color: '#64748b',
    fontSize: 11,
    marginTop: 2,
  },
  inviteActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  inviteActionBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  roleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  roleOptionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  memberSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    marginBottom: 12,
    gap: 8,
  },
  memberSearchInput: {
    flex: 1,
    color: '#f1f5f9',
    fontSize: 14,
    paddingVertical: 10,
  },
});
