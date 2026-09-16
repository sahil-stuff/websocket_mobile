import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, TouchableOpacity, SafeAreaView, ScrollView, ActivityIndicator, Alert, Switch } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { axiosClient } from '../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../src/core/api/endpoints';

const MEETING_TYPES = ['meeting', 'webinar', 'class', 'event'] as const;
type MeetingType = typeof MEETING_TYPES[number];

import { useToast } from '../../src/context/ToastContext';

export default function ScheduleMeetingScreen() {
  const router = useRouter();
  const { showSuccess, showError } = useToast();
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [meetingType, setMeetingType] = useState<MeetingType>('meeting');
  const [maxParticipants, setMaxParticipants] = useState('100');
  const [isPublic, setIsPublic] = useState(true);
  // Date/time stored as simple strings for form input
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');

  const handleSchedule = async () => {
    if (!name.trim()) return showError('Meeting name is required');
    if (!date.trim() || !time.trim()) return showError('Please enter date and time');
    setLoading(true);
    try {
      const scheduledAt = new Date(`${date}T${time}`).toISOString();
      const res = await axiosClient.post(ENDPOINTS.MEETINGS.CREATE, {
        name: name.trim(),
        description: description.trim(),
        isPublic,
        type: meetingType,
        maxParticipants: parseInt(maxParticipants) || 100,
        scheduledAt,
      });
      if (res.data.success) {
        showSuccess(`"${name}" scheduled for ${date} at ${time}.`);
        router.back();
      } else {
        showError(res.data.message || 'Failed to schedule');
      }
    } catch (err: any) {
      showError(err.response?.data?.message || 'Network error');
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
        <Text style={s.headerTitle}>Schedule Meeting</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView style={s.content} contentContainerStyle={{ paddingBottom: 40 }}>
        <Text style={s.label}>Meeting Name *</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="E.g., Weekly Standup"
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

        <Text style={s.label}>Date</Text>
        <TextInput
          value={date}
          onChangeText={setDate}
          placeholder="YYYY-MM-DD (e.g. 2026-09-15)"
          placeholderTextColor="#64748b"
          style={s.input}
          keyboardType="numeric"
        />

        <Text style={s.label}>Time</Text>
        <TextInput
          value={time}
          onChangeText={setTime}
          placeholder="HH:MM (e.g. 14:30)"
          placeholderTextColor="#64748b"
          style={s.input}
          keyboardType="numeric"
        />

        <Text style={s.label}>Type</Text>
        <View style={s.typeRow}>
          {MEETING_TYPES.map(t => (
            <TouchableOpacity
              key={t}
              style={[s.typeBtn, meetingType === t && s.typeBtnActive]}
              onPress={() => setMeetingType(t)}
            >
              <Text style={[s.typeBtnText, meetingType === t && s.typeBtnTextActive]}>
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </Text>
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
            <Text style={{ color: '#64748b', fontSize: 12, marginTop: 2 }}>
              {isPublic ? 'Anyone with the link can join' : 'Only invited users can join'}
            </Text>
          </View>
          <TouchableOpacity onPress={() => setIsPublic(!isPublic)} style={[s.toggle, isPublic && s.toggleOn]}>
            <View style={[s.toggleKnob, isPublic && s.toggleKnobOn]} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={s.btn} onPress={handleSchedule} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Feather name="calendar" size={20} color="#fff" />
              <Text style={s.btnText}>Schedule Meeting</Text>
            </View>
          )}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
  content: { flex: 1, padding: 20 },
  label: { color: '#94a3b8', fontSize: 14, fontWeight: '600', marginBottom: 8, marginTop: 20 },
  input: { backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, padding: 16, color: '#fff', fontSize: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  typeRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  typeBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: '#334155' },
  typeBtnActive: { backgroundColor: '#3b82f6', borderColor: '#3b82f6' },
  typeBtnText: { color: '#64748b', fontSize: 14 },
  typeBtnTextActive: { color: '#fff' },
  toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 20, backgroundColor: 'rgba(255,255,255,0.05)', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  toggle: { width: 50, height: 28, borderRadius: 14, backgroundColor: '#334155', justifyContent: 'center', paddingHorizontal: 2 },
  toggleOn: { backgroundColor: '#3b82f6' },
  toggleKnob: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff' },
  toggleKnobOn: { alignSelf: 'flex-end' },
  btn: { backgroundColor: '#3b82f6', borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 32 },
  btnText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
});
