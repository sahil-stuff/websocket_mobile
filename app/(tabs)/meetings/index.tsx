import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView, Alert,
  StyleSheet, Platform, StatusBar, ActivityIndicator, Modal, Switch, KeyboardAvoidingView
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';
import { socketClient } from '../../../src/core/socket/socketClient';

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
        Alert.alert('Error', err?.response?.data?.message || 'Could not fetch meetings');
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
        Alert.alert('Not Found', 'No meeting found with that code');
        return;
      }
      // For private meetings the code is sent in the body
      await axiosClient.post(ENDPOINTS.MEETINGS.JOIN(found._id), { code: joinCode.trim().toUpperCase() });
      router.push(`/meetings/room/${found._id}` as any);
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Invalid code or meeting not found');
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
        if (Platform.OS === 'ios') {
          Alert.prompt('Meeting Code Required', 'Please enter the meeting code to join:', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Join',
              onPress: (enteredCode) => {
                if (enteredCode) handleJoinMeeting(meeting, enteredCode);
              },
            },
          ]);
        } else {
          const codeOnCard = meeting.uniqueCode || (meeting as any).code;
          Alert.alert(
            'Meeting Code Required',
            codeOnCard
              ? `Meeting code is required. Would you like to use code '${codeOnCard}' to join?`
              : 'Meeting code is required. Enter the code in the top bar to join.',
            codeOnCard
              ? [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Use Code & Join', onPress: () => handleJoinMeeting(meeting, codeOnCard) },
                ]
              : [{ text: 'OK' }]
          );
        }
      } else if (err.response?.status === 404 || msg.toLowerCase().includes('not found')) {
        Alert.alert('Meeting Unavailable', 'This meeting no longer exists. Refreshing list...');
        fetchMeetings();
      } else {
        Alert.alert('Error', msg);
      }
    }
  };

  const handleCreateMeeting = async () => {
    if (!createForm.name.trim()) { Alert.alert('Error', 'Meeting name is required'); return; }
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
      const newMeeting: Meeting = res.data?.data?.meeting || res.data?.data || res.data;
      setShowCreateModal(false);
      setCreateForm({ name: '', description: '', isPublic: true, maxParticipants: '100', scheduleStart: '', type: 'meeting', showOnMap: false, breakoutRooms: '0' });
      if (newMeeting?._id) {
        fetchMeetings();
        Alert.alert('Meeting Created', `Code: ${newMeeting.uniqueCode || newMeeting._id}`, [
          { text: 'Join Now', onPress: () => router.push(`/meetings/room/${newMeeting._id}` as any) },
          { text: 'OK' },
        ]);
      } else {
        // Still refresh even if we can't parse the ID
        fetchMeetings();
        Alert.alert('Meeting Created', 'Your meeting was created successfully');
      }
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Could not create meeting');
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
    return (
      <View key={meeting._id || i} style={s.meetingCard}>
        <View style={s.meetingCardTop}>
          <View style={s.dateBox}>
            <Text style={s.dateMonth}>{startDate.toLocaleString('default', { month: 'short' }).toUpperCase()}</Text>
            <Text style={s.dateDay}>{startDate.getDate()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Text style={s.meetingTitle} numberOfLines={1}>{title}</Text>
              <View style={[s.badge, { backgroundColor: badge.color + '22', borderColor: badge.color }]}>
                <Text style={[s.badgeText, { color: badge.color }]}>{badge.label}</Text>
              </View>
            </View>
            <Text style={s.meetingMeta}>by {host}</Text>
            <Text style={s.meetingTime}>
              {startDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {participantCount} participants
            </Text>
          </View>
        </View>
        <View style={s.meetingCardBottom}>
          <Text style={s.codeText}>{meeting.uniqueCode ? `Code: ${meeting.uniqueCode}` : ''}</Text>
          <View style={{flexDirection: 'row', gap: 8}}>
            <TouchableOpacity style={s.joinBtn} onPress={() => handleJoinMeeting(meeting)}>
              <Text style={s.joinBtnText}>Join Now</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.joinBtn} onPress={async () => {
              try {
                // Dummy user ID for waiting room approval testing as requested
                await axiosClient.post(ENDPOINTS.MEETINGS.WAITING_ROOM_APPROVE(meeting._id, 'dummy-user-id'));
                Alert.alert('Success', 'Approved user');
              } catch (e) {
                Alert.alert('Error', 'Failed to approve');
              }
            }}>
              <Text style={s.joinBtnText}>Approve</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      {/* Header */}
      <View style={s.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
            <MaterialIcons name="arrow-back" size={20} color="#cbd5e1" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Meetings</Text>
        </View>
        <TouchableOpacity style={s.backBtn} onPress={() => setShowCreateModal(true)}>
          <MaterialIcons name="video-call" size={20} color="#3b82f6" />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color="#3b82f6" />
        </View>
      ) : (
        <ScrollView contentContainerStyle={s.content}>
          {/* Join by Code */}
          <View style={s.searchBox}>
            <MaterialIcons name="link" size={18} color="#94a3b8" />
            <TextInput
              placeholder="Enter meeting code..."
              placeholderTextColor="#64748b"
              style={s.searchInput}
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
            <TouchableOpacity style={s.actionCard} onPress={() => setShowCreateModal(true)}>
              <View style={[s.iconWrap, { backgroundColor: 'rgba(59,130,246,0.2)' }]}>
                <MaterialIcons name="video-call" size={24} color="#3b82f6" />
              </View>
              <View>
                <Text style={s.actionTitle}>New Meeting</Text>
                <Text style={s.actionSub}>Start instantly</Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity style={s.actionCard} onPress={() => router.push('/meetings/schedule' as any)}>
              <View style={[s.iconWrap, { backgroundColor: 'rgba(16,185,129,0.2)' }]}>
                <MaterialIcons name="calendar-month" size={24} color="#10b981" />
              </View>
              <View>
                <Text style={s.actionTitle}>Schedule</Text>
                <Text style={s.actionSub}>Plan ahead</Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* Tabs */}
          <View style={s.tabs}>
            <TouchableOpacity
              style={[s.tab, activeTab === 'upcoming' && s.activeTab]}
              onPress={() => setActiveTab('upcoming')}
            >
              <Text style={[s.tabText, activeTab === 'upcoming' && s.activeTabText]}>Upcoming</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.tab, activeTab === 'discover' && s.activeTab]}
              onPress={() => setActiveTab('discover')}
            >
              <Text style={[s.tabText, activeTab === 'discover' && s.activeTabText]}>Discover</Text>
            </TouchableOpacity>
          </View>

          {activeTab === 'upcoming' && (
            meetings.length === 0
              ? <Text style={s.emptyText}>No upcoming meetings</Text>
              : meetings.map((m, i) => renderMeetingCard(m, i))
          )}
          {activeTab === 'discover' && (
            publicMeetings.length === 0
              ? <Text style={s.emptyText}>No public meetings available</Text>
              : publicMeetings.map((m, i) => renderMeetingCard(m, i))
          )}
        </ScrollView>
      )}

      {/* Create Meeting Modal */}
      <Modal visible={showCreateModal} animationType="slide" transparent onRequestClose={() => setShowCreateModal(false)}>
        <View style={s.modalOverlay}>
          <View style={s.modalSheet}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>New Meeting</Text>
              <TouchableOpacity onPress={() => setShowCreateModal(false)}>
                <MaterialIcons name="close" size={24} color="#94a3b8" />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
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
          </View>
        </View>
      </Modal>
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
