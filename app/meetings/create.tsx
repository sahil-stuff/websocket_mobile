import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, SafeAreaView, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { axiosClient } from '../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../src/core/api/endpoints';
import { useToast } from '../../src/context/ToastContext';

export default function CreateMeetingScreen() {
  const router = useRouter();
  const { showSuccess, showError } = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [meetingType, setMeetingType] = useState<'meeting' | 'webinar' | 'class' | 'event'>('meeting');
  const [maxParticipants, setMaxParticipants] = useState('100');
  const [isPublic, setIsPublic] = useState(true);
  const [joinCode, setJoinCode] = useState('');
  const [mode, setMode] = useState<'create' | 'join'>('create');

  const handleCreate = async () => {
    if (!name.trim()) return showError('Meeting name is required');
    setLoading(true);
    try {
      const res = await axiosClient.post(ENDPOINTS.MEETINGS.CREATE, {
        name: name.trim(),
        description: description.trim(),
        isPublic,
        type: meetingType,
        maxParticipants: parseInt(maxParticipants) || 100,
      });
      if (res.data?.success) {
        const newMeeting = res.data?.data?.meeting || res.data?.data || res.data;
        const meetingId = newMeeting?._id || newMeeting?.id;
        if (meetingId) {
          router.replace(`/meetings/room/${meetingId}`);
        } else {
          showError('Failed to parse meeting details.');
        }
      } else {
        showError(res.data?.message || 'Failed to create meeting');
      }
    } catch (err: any) {
      console.error('[MeetingCreateError]', err);
      showError(err.response?.data?.message || err.message || 'Network error');
    } finally {
      setLoading(false);
    }
  };

  const handleJoinByCode = async () => {
    if (!joinCode.trim()) return showError('Please enter a meeting code');
    setLoading(true);
    try {
      const res = await axiosClient.get(ENDPOINTS.MEETINGS.BY_CODE(joinCode.trim().toUpperCase()));
      if (res.data.success) {
        router.replace(`/meetings/room/${res.data.data.meeting._id}`);
      } else {
        showError(res.data.message || 'Meeting not found');
      }
    } catch (err: any) {
      showError(err.response?.data?.message || 'Invalid code');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={s.root}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
          <MaterialIcons name="close" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>New Meeting</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView style={s.content} contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={s.modeTabs}>
          <TouchableOpacity style={[s.modeTab, mode === 'create' && s.modeTabActive]} onPress={() => setMode('create')}>
            <Text style={[s.modeTabText, mode === 'create' && s.modeTabTextActive]}>Create</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.modeTab, mode === 'join' && s.modeTabActive]} onPress={() => setMode('join')}>
            <Text style={[s.modeTabText, mode === 'join' && s.modeTabTextActive]}>Join by Code</Text>
          </TouchableOpacity>
        </View>

        {mode === 'join' ? (
          <View>
            <Text style={s.label}>Meeting Code</Text>
            <TextInput
              value={joinCode}
              onChangeText={text => setJoinCode(text.toUpperCase())}
              placeholder="Enter 8-character code"
              placeholderTextColor="#64748b"
              style={[s.input, { letterSpacing: 4, textAlign: 'center', fontSize: 20 }]}
              autoCapitalize="characters"
              maxLength={8}
            />
            <TouchableOpacity style={s.btn} onPress={handleJoinByCode} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Join Meeting</Text>}
            </TouchableOpacity>
          </View>
        ) : (
          <View>
            <Text style={s.label}>Meeting Name *</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="E.g., Team Sync"
              placeholderTextColor="#64748b"
              style={s.input}
            />

            <Text style={s.label}>Description (Optional)</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="What's this meeting about?"
              placeholderTextColor="#64748b"
              style={[s.input, { height: 90, textAlignVertical: 'top' }]}
              multiline
            />

            <Text style={s.label}>Type</Text>
            <View style={s.typeRow}>
              {(['meeting', 'webinar', 'class', 'event'] as const).map(t => (
                <TouchableOpacity key={t} style={[s.typeBtn, meetingType === t && s.typeBtnActive]} onPress={() => setMeetingType(t)}>
                  <Text style={[s.typeBtnText, meetingType === t && s.typeBtnTextActive]}>{t.charAt(0).toUpperCase() + t.slice(1)}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={s.label}>Max Participants</Text>
            <TextInput
              value={maxParticipants}
              onChangeText={setMaxParticipants}
              placeholder="100"
              placeholderTextColor="#64748b"
              style={s.input}
              keyboardType="numeric"
            />

            <View style={s.toggleRow}>
              <View>
                <Text style={{ color: '#e2e8f0', fontWeight: '600' }}>Public Meeting</Text>
                <Text style={{ color: '#64748b', fontSize: 12, marginTop: 2 }}>{isPublic ? 'Anyone with the link can join' : 'Only invited users can join'}</Text>
              </View>
              <TouchableOpacity onPress={() => setIsPublic(!isPublic)} style={[s.toggle, isPublic && s.toggleOn]}>
                <View style={[s.toggleKnob, isPublic && s.toggleKnobOn]} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={s.btn} onPress={handleCreate} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Start Meeting</Text>}
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
  content: { padding: 20, gap: 16 },
  label: { color: '#94a3b8', fontSize: 14, fontWeight: '600', marginBottom: -8 },
  input: { backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, padding: 16, color: '#fff', fontSize: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  btn: { backgroundColor: '#3b82f6', borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 20 },
  btnText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  modeTabs: { flexDirection: 'row', backgroundColor: '#1e293b', borderRadius: 12, padding: 4, marginBottom: 24 },
  modeTab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 10 },
  modeTabActive: { backgroundColor: '#3b82f6' },
  modeTabText: { color: '#64748b', fontWeight: 'bold' },
  modeTabTextActive: { color: '#fff' },
  typeRow: { flexDirection: 'row', gap: 8, marginTop: 4, marginBottom: 8, flexWrap: 'wrap' },
  typeBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: '#334155' },
  typeBtnActive: { backgroundColor: '#3b82f6', borderColor: '#3b82f6' },
  typeBtnText: { color: '#64748b', fontSize: 14 },
  typeBtnTextActive: { color: '#fff' },
  toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, marginBottom: 8, backgroundColor: 'rgba(255,255,255,0.05)', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  toggle: { width: 50, height: 28, borderRadius: 14, backgroundColor: '#334155', justifyContent: 'center', paddingHorizontal: 2 },
  toggleOn: { backgroundColor: '#3b82f6' },
  toggleKnob: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff' },
  toggleKnobOn: { alignSelf: 'flex-end' },
});
