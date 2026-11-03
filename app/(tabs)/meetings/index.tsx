import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, Platform, StatusBar, ActivityIndicator, Switch, KeyboardAvoidingView
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';
import { socketClient } from '../../../src/core/socket/socketClient';
import { useTheme } from '../../../src/hooks/useTheme';
import { useToast } from '../../../src/context/ToastContext';
import { useAlert } from '../../../src/context/AlertContext';
import { ModalWrapper } from '../../../src/components/ui/ModalWrapper';
import { MeetingSkeleton } from '../../../src/components/ui/MeetingSkeleton';
import { useUserProfileNavigation } from '../../../src/hooks/useUserProfileNavigation';

interface Meeting {
  _id: string;
  title?: string;
  name?: string;
  description?: string;
  creator?: { _id?: string; name?: string; username?: string; handle?: string };
  host?: { name?: string; username?: string };
  participants?: any[];
  startTime?: string;
  schedule?: { startTime?: string };
  isPublic?: boolean;
  uniqueCode?: string;
  status?: 'live' | 'scheduled' | 'ended';
}

export default function MeetingsLandingScreen() {
  const router = useRouter();
  const { navigateToProfile, resolveTarget } = useUserProfileNavigation();
  const { isDark, colors } = useTheme();
  const { showSuccess, showError, showInfo } = useToast();
  const { showAlert, showConfirm, showPrompt } = useAlert();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [publicMeetings, setPublicMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'upcoming' | 'discover'>('upcoming');
  const [joinCode, setJoinCode] = useState('');
  const [joiningCode, setJoiningCode] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '', description: '', isPublic: true, maxParticipants: '100', scheduleStart: '',
    type: 'meeting' as 'meeting' | 'webinar' | 'class' | 'event',
    showOnMap: false,
    breakoutRooms: '0',
  });
  const [creating, setCreating] = useState(false);

  const fetchMeetings = () => {
    setLoading(true);
    axiosClient.get(ENDPOINTS.MEETINGS.LIST)
      .then((res) => {
        // backend: { success, data: { meetings: [...] } }
        const payload = res.data?.data;
        const list: Meeting[] = Array.isArray(payload)
          ? payload
          : (payload?.meetings || []);
        setMeetings(list.filter(m => m.status !== 'ended'));
        setPublicMeetings(list.filter(m => m.isPublic));
      })
      .catch((err) => {
        console.error('fetchMeetings error', err?.response?.data || err.message);
        showError(err?.response?.data?.message || 'Could not fetch meetings');
        setMeetings([]);
      })
      .finally(() => setLoading(false));
  };

  // Refresh list every time the screen comes into focus (catches deletions after leave)
  useFocusEffect(useCallback(() => { fetchMeetings(); }, []));

  useEffect(() => {
    const socket = socketClient.getSocket();
    if (!socket) return;
    const onUserJoined = (data: { meetingId: string; participantCount?: number }) => {
      setMeetings(prev => prev.map(m =>
        m._id === data.meetingId && data.participantCount !== undefined
          ? { ...m, participants: Array(data.participantCount).fill({}) }
          : m
      ));
    };
    socket.on('meeting:user-joined', onUserJoined);
    return () => { socket.off('meeting:user-joined', onUserJoined); };
  }, []);

  const handleJoinByCode = async () => {
    if (!joinCode.trim()) return;
    setJoiningCode(true);
    try {
      // Search for the meeting by uniqueCode, then join it
      const searchRes = await axiosClient.get(`${ENDPOINTS.MEETINGS.LIST}?uniqueCode=${joinCode.trim().toUpperCase()}`);
      const payload = searchRes.data?.data;
      const list: Meeting[] = Array.isArray(payload) ? payload : (payload?.meetings || []);
      const found = list[0];
      if (!found?._id) {
        showError('No meeting found with that code');
        return;
      }
      // For private meetings the code is sent in the body
      await axiosClient.post(ENDPOINTS.MEETINGS.JOIN(found._id), { code: joinCode.trim().toUpperCase() });
      router.push(`/meetings/room/${found._id}` as any);
    } catch (err: any) {
      showError(err.response?.data?.message || 'Invalid code or meeting not found');
    } finally {
      setJoiningCode(false);
    }
  };

  const handleJoinMeeting = async (meeting: Meeting, inputCode?: string) => {
    try {
      const codeToPass = inputCode || meeting.uniqueCode || (meeting as any).code;
      const body = codeToPass ? { code: codeToPass.toString().trim().toUpperCase() } : {};
      await axiosClient.post(ENDPOINTS.MEETINGS.JOIN(meeting._id), body);
      router.push(`/meetings/room/${meeting._id}` as any);
    } catch (err: any) {
      const msg = err.response?.data?.message || err.response?.data?.error || err.message || 'Could not join meeting';
      if (
        err.response?.status === 403 ||
        err.response?.status === 400 ||
        msg.toLowerCase().includes('code') ||
        msg.toLowerCase().includes('validation error')
      ) {
        const codeOnCard = meeting.uniqueCode || (meeting as any).code;
        if (codeOnCard) {
          showConfirm({
            title: 'Meeting Code Required',
            message: `Meeting code is required. Would you like to use code '${codeOnCard}' to join?`,
            confirmText: 'Use Code & Join',
            cancelText: 'Cancel',
            onConfirm: () => handleJoinMeeting(meeting, codeOnCard)
          });
        } else {
          showPrompt({
            title: 'Meeting Code Required',
            message: 'Please enter the meeting code to join:',
            placeholder: 'e.g. ABC12345',
            confirmText: 'Join',
            cancelText: 'Cancel',
            onConfirm: (enteredCode) => {
              if (enteredCode) handleJoinMeeting(meeting, enteredCode);
            }
          });
        }
      } else if (err.response?.status === 404 || msg.toLowerCase().includes('not found')) {
        showError('This meeting no longer exists. Refreshing list...');
        fetchMeetings();
      } else {
        showError(msg);
      }
    }
  };

  const handleCreateMeeting = async () => {
    if (!createForm.name.trim()) { showError('Meeting name is required'); return; }
    setCreating(true);
    try {
      const payload: any = {
        name: createForm.name.trim(),
        description: createForm.description.trim(),
        isPublic: createForm.isPublic,
        maxParticipants: parseInt(createForm.maxParticipants) || 100,
        breakoutRooms: parseInt(createForm.breakoutRooms) || 0,
      };
      if (createForm.scheduleStart.trim()) {
        try { payload.scheduledAt = new Date(createForm.scheduleStart).toISOString(); } catch (_) {}
      }
      const res = await axiosClient.post(ENDPOINTS.MEETINGS.CREATE, payload);
      // backend returns { success, data: { meeting: {...} } }
      const newMeeting: Meeting = res.data?.data?.meeting || res.data?.data || res.data?.meeting || res.data;
      setShowCreateModal(false);
      setCreateForm({ name: '', description: '', isPublic: true, maxParticipants: '100', scheduleStart: '', type: 'meeting', showOnMap: false, breakoutRooms: '0' });
      if (newMeeting?._id) {
        fetchMeetings();
        showConfirm({
          title: 'Meeting Created',
          message: `Meeting created! Code: ${newMeeting.uniqueCode || newMeeting._id}`,
          confirmText: 'Join Now',
          cancelText: 'Done',
          onConfirm: () => router.push(`/meetings/room/${newMeeting._id}` as any)
        });
      } else {
        fetchMeetings();
        showSuccess('Your meeting was created successfully');
      }
    } catch (err: any) {
      console.error('[MeetingCreateError]', err);
      const msg = err.response?.data?.message || err.message || 'Could not create meeting';
      showError(msg);
    } finally {
      setCreating(false);
    }
  };

  const getStatusBadge = (m: Meeting) => {
    if (m.status === 'live') return { label: 'LIVE', color: '#ef4444' };
    if (m.status === 'scheduled') return { label: 'SCHEDULED', color: '#3b82f6' };
    return { label: 'UPCOMING', color: '#64748b' };
  };

  const renderMeetingCard = (meeting: Meeting, i: number) => {
    const badge = getStatusBadge(meeting);
    const title = meeting.name || meeting.title || 'Untitled Meeting';
    const host = meeting.creator?.name || meeting.creator?.username || meeting.host?.name || meeting.host?.username || 'Host';
    const participantCount = meeting.participants?.length || 0;
    const startDate = new Date(meeting.startTime || meeting.schedule?.startTime || Date.now());
    const hostTarget = meeting.creator?.handle
      ? { handle: meeting.creator.handle, _id: meeting.creator?._id }
      : (meeting.creator?._id ? { _id: meeting.creator._id } : null);
    const canNavigateHost = Boolean(resolveTarget(hostTarget));

    return (
      <View key={meeting._id || i} style={[s.meetingCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
        <View style={s.meetingCardTop}>
          <View style={s.dateBox}>
            <Text style={s.dateMonth}>{startDate.toLocaleString('default', { month: 'short' }).toUpperCase()}</Text>
            <Text style={[s.dateDay, { color: colors.textPrimary }]}>{startDate.getDate()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Text style={[s.meetingTitle, { color: colors.textPrimary }]} numberOfLines={1}>{title}</Text>
              <View style={[s.badge, { backgroundColor: badge.color + '22', borderColor: badge.color }]}>
                <Text style={[s.badgeText, { color: badge.color }]}>{badge.label}</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
              <Text style={[s.meetingMeta, { color: colors.textSecondary }]}>by</Text>
              {canNavigateHost ? (
                <TouchableOpacity
                  onPress={() => navigateToProfile(hostTarget, { rootStack: false })}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${host}'s profile`}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <Text style={[s.meetingMeta, { color: '#3b82f6', fontWeight: '600' }]}>{host}</Text>
                </TouchableOpacity>
              ) : (
                <Text style={[s.meetingMeta, { color: colors.textSecondary }]}>{host}</Text>
              )}
            </View>
            <Text style={[s.meetingTime, { color: colors.textMuted }]}>
              {startDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {participantCount} participants
            </Text>
          </View>
        </View>
        <View style={[s.meetingCardBottom, { borderTopColor: colors.rowBorder }]}>
          <Text style={[s.codeText, { color: colors.textMuted }]}>{meeting.uniqueCode ? `Code: ${meeting.uniqueCode}` : ''}</Text>
          <View style={{flexDirection: 'row', gap: 8}}>
            <TouchableOpacity style={s.joinBtn} onPress={() => handleJoinMeeting(meeting)}>
              <Text style={s.joinBtnText}>Join Now</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView style={[s.root, { backgroundColor: colors.bg }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <StatusBar barStyle={colors.statusBar} />
      {/* Header */}
      <View style={[s.header, { backgroundColor: colors.headerBg, borderBottomWidth: 1, borderBottomColor: colors.headerBorder }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => router.back()} style={[s.backBtn, { backgroundColor: colors.iconBg }]}>
            <MaterialIcons name="arrow-back" size={20} color={colors.iconColor} />
          </TouchableOpacity>
          <Text style={[s.headerTitle, { color: colors.textPrimary }]}>Meetings</Text>
        </View>
        <TouchableOpacity style={[s.backBtn, { backgroundColor: colors.iconBg }]} onPress={() => setShowCreateModal(true)}>
          <MaterialIcons name="video-call" size={20} color="#3b82f6" />
        </TouchableOpacity>
      </View>

      {loading ? (
        <MeetingSkeleton />
      ) : (
        <ScrollView contentContainerStyle={s.content}>
          {/* Join by Code */}
          <View style={[s.searchBox, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder }]}>
            <MaterialIcons name="link" size={18} color={colors.textMuted} />
            <TextInput
              placeholder="Enter meeting code..."
              placeholderTextColor={colors.textMuted}
              style={[s.searchInput, { color: colors.textPrimary }]}
              value={joinCode}
              onChangeText={setJoinCode}
              onSubmitEditing={handleJoinByCode}
              returnKeyType="join"
            />
            <TouchableOpacity
              style={[s.joinCodeBtn, { opacity: joiningCode ? 0.6 : 1 }]}
              onPress={handleJoinByCode}
              disabled={joiningCode}
            >
              {joiningCode
                ? <ActivityIndicator size="small" color="#fff" />
                : <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 12 }}>Join</Text>
              }
            </TouchableOpacity>
          </View>

          {/* Action Grid */}
          <View style={s.actionGrid}>
            <TouchableOpacity style={[s.actionCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]} onPress={() => setShowCreateModal(true)}>
              <View style={[s.iconWrap, { backgroundColor: 'rgba(59,130,246,0.2)' }]}>
                <MaterialIcons name="video-call" size={24} color="#3b82f6" />
              </View>
              <View>
                <Text style={[s.actionTitle, { color: colors.textPrimary }]}>New Meeting</Text>
                <Text style={[s.actionSub, { color: colors.textMuted }]}>Start instantly</Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity style={[s.actionCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]} onPress={() => router.push('/meetings/schedule' as any)}>
              <View style={[s.iconWrap, { backgroundColor: 'rgba(16,185,129,0.2)' }]}>
                <MaterialIcons name="calendar-month" size={24} color="#10b981" />
              </View>
              <View>
                <Text style={[s.actionTitle, { color: colors.textPrimary }]}>Schedule</Text>
                <Text style={[s.actionSub, { color: colors.textMuted }]}>Plan ahead</Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* Tabs */}
          <View style={s.tabs}>
            <TouchableOpacity
              style={[s.tab, { backgroundColor: colors.iconBg }, activeTab === 'upcoming' && s.activeTab]}
              onPress={() => setActiveTab('upcoming')}
            >
              <Text style={[s.tabText, { color: colors.textSecondary }, activeTab === 'upcoming' && s.activeTabText]}>Upcoming</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.tab, { backgroundColor: colors.iconBg }, activeTab === 'discover' && s.activeTab]}
              onPress={() => setActiveTab('discover')}
            >
              <Text style={[s.tabText, { color: colors.textSecondary }, activeTab === 'discover' && s.activeTabText]}>Discover</Text>
            </TouchableOpacity>
          </View>

          {activeTab === 'upcoming' && (
            meetings.length === 0
              ? <Text style={[s.emptyText, { color: colors.textMuted }]}>No upcoming meetings</Text>
              : meetings.map((m, i) => renderMeetingCard(m, i))
          )}
          {activeTab === 'discover' && (
            publicMeetings.length === 0
              ? <Text style={[s.emptyText, { color: colors.textMuted }]}>No public meetings available</Text>
              : publicMeetings.map((m, i) => renderMeetingCard(m, i))
          )}
        </ScrollView>
      )}

      {/* Create Meeting Modal */}
      <ModalWrapper
        visible={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="New Meeting"
        position="bottom"
      >
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
          <Text style={s.label}>Meeting Name *</Text>
          <TextInput
            style={s.input}
            placeholder="e.g. Weekly Team Sync"
            placeholderTextColor="#64748b"
            value={createForm.name}
            onChangeText={v => setCreateForm(f => ({ ...f, name: v }))}
          />

          <Text style={s.label}>Type</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
            {(['meeting', 'webinar', 'class', 'event'] as const).map(t => (
              <TouchableOpacity
                key={t}
                onPress={() => setCreateForm(f => ({ ...f, type: t }))}
                style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, borderWidth: 1, borderColor: createForm.type === t ? '#3b82f6' : '#334155', backgroundColor: createForm.type === t ? '#3b82f6' : 'transparent' }}
              >
                <Text style={{ color: createForm.type === t ? '#fff' : '#94a3b8', fontSize: 13, fontWeight: '600' }}>
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={s.label}>Description</Text>
          <TextInput
            style={[s.input, { height: 72, textAlignVertical: 'top' }]}
            placeholder="Optional..."
            placeholderTextColor="#64748b"
            multiline
            value={createForm.description}
            onChangeText={v => setCreateForm(f => ({ ...f, description: v }))}
          />
          <Text style={s.label}>Max Participants</Text>
          <TextInput
            style={s.input}
            placeholder="50"
            placeholderTextColor="#64748b"
            keyboardType="numeric"
            value={createForm.maxParticipants}
            onChangeText={v => setCreateForm(f => ({ ...f, maxParticipants: v }))}
          />
          <Text style={s.label}>Schedule Start (optional)</Text>
          <TextInput
            style={s.input}
            placeholder="e.g. 2026-09-15T14:00"
            placeholderTextColor="#64748b"
            value={createForm.scheduleStart}
            onChangeText={v => setCreateForm(f => ({ ...f, scheduleStart: v }))}
          />

          <Text style={s.label}>Breakout Rooms (0 = none)</Text>
          <TextInput
            style={s.input}
            placeholder="0"
            placeholderTextColor="#64748b"
            keyboardType="numeric"
            value={createForm.breakoutRooms}
            onChangeText={v => setCreateForm(f => ({ ...f, breakoutRooms: v }))}
          />

          <View style={s.toggleRow}>
            <Text style={s.label}>Public Meeting</Text>
            <Switch
              value={createForm.isPublic}
              onValueChange={v => setCreateForm(f => ({ ...f, isPublic: v }))}
              trackColor={{ true: '#3b82f6', false: '#334155' }}
              thumbColor="#fff"
            />
          </View>
          <View style={s.toggleRow}>
            <Text style={s.label}>Show on Map</Text>
            <Switch
              value={createForm.showOnMap}
              onValueChange={v => setCreateForm(f => ({ ...f, showOnMap: v }))}
              trackColor={{ true: '#10b981', false: '#334155' }}
              thumbColor="#fff"
            />
          </View>
          <TouchableOpacity
            style={[s.createBtn, creating && { opacity: 0.6 }]}
            onPress={handleCreateMeeting}
            disabled={creating}
          >
            {creating
              ? <ActivityIndicator color="#fff" />
              : <Text style={s.createBtnText}>Create Meeting</Text>
            }
          </TouchableOpacity>
        </ScrollView>
      </ModalWrapper>
    </KeyboardAvoidingView>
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
    paddingHorizontal: 20, paddingBottom: 14,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 12 : 12,
    backgroundColor: '#090d16',
  },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#ffffff' },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, ...GLASS,
    alignItems: 'center', justifyContent: 'center',
  },
  content: { padding: 16, gap: 16 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    ...GLASS, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 10,
  },
  searchInput: { flex: 1, color: '#ffffff', fontSize: 14 },
  joinCodeBtn: {
    backgroundColor: '#3b82f6', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10,
  },
  actionGrid: { flexDirection: 'row', gap: 12 },
  actionCard: { flex: 1, ...GLASS, borderRadius: 20, padding: 16, gap: 12 },
  iconWrap: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  actionTitle: { color: '#ffffff', fontWeight: 'bold', fontSize: 14 },
  actionSub: { color: '#64748b', fontSize: 11, marginTop: 4 },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { paddingHorizontal: 20, paddingVertical: 8, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.05)' },
  activeTab: { backgroundColor: '#1d4ed8' },
  tabText: { color: '#94a3b8', fontSize: 13, fontWeight: '600' },
  activeTabText: { color: '#ffffff' },
  emptyText: { color: '#64748b', textAlign: 'center', marginTop: 20 },
  meetingCard: { ...GLASS, borderRadius: 20, padding: 16, marginBottom: 4 },
  meetingCardTop: { flexDirection: 'row', gap: 14, marginBottom: 14 },
  dateBox: {
    width: 52, height: 52, borderRadius: 12,
    backgroundColor: 'rgba(168,85,247,0.15)',
    borderWidth: 1, borderColor: 'rgba(168,85,247,0.3)',
    alignItems: 'center', justifyContent: 'center',
  },
  dateMonth: { color: '#c084fc', fontSize: 10, fontWeight: 'bold' },
  dateDay: { color: '#ffffff', fontSize: 18, fontWeight: 'bold' },
  meetingTitle: { color: '#ffffff', fontSize: 15, fontWeight: 'bold', flex: 1 },
  meetingMeta: { color: '#94a3b8', fontSize: 12 },
  meetingTime: { color: '#64748b', fontSize: 12, marginTop: 2 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, borderWidth: 1 },
  badgeText: { fontSize: 9, fontWeight: 'bold' },
  meetingCardBottom: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)', paddingTop: 12,
  },
  codeText: { color: '#64748b', fontSize: 11 },
  joinBtn: { backgroundColor: '#2563eb', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 12 },
  joinBtnText: { color: '#ffffff', fontSize: 12, fontWeight: 'bold' },
  // modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: '#0f172a', borderTopLeftRadius: 28, borderTopRightRadius: 28,
    padding: 24, maxHeight: '85%',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
  },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20,
  },
  modalTitle: { color: '#ffffff', fontSize: 18, fontWeight: 'bold' },
  label: { color: '#94a3b8', fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 14 },
  input: {
    backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)', borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, color: '#ffffff', fontSize: 14,
  },
  toggleRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14,
  },
  createBtn: {
    backgroundColor: '#3b82f6', borderRadius: 16, paddingVertical: 14,
    alignItems: 'center', marginTop: 24, marginBottom: 8,
  },
  createBtnText: { color: '#ffffff', fontWeight: 'bold', fontSize: 16 },
});
