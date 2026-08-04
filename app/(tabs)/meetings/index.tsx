import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView, Alert,
  StyleSheet, Platform, StatusBar, ActivityIndicator
} from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';

export default function MeetingsLandingScreen() {
  const router = useRouter();
  const [meetings, setMeetings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axiosClient.get(ENDPOINTS.MEETINGS.LIST)
      .then((res) => {
        setMeetings(res.data.data || res.data || []);
      })
      .catch((err) => {
        console.error('Error fetching meetings', err);
        Alert.alert('Error', 'Could not fetch meetings');
        setMeetings([]);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <View style={s.root}>
      {/* Header */}
      <View style={s.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
            <MaterialIcons name="arrow-back" size={20} color="#cbd5e1" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Meetings</Text>
        </View>
        <TouchableOpacity style={s.backBtn}>
          <MaterialIcons name="videocam" size={20} color="#3b82f6" />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color="#3b82f6" />
        </View>
      ) : (
      <ScrollView contentContainerStyle={s.content}>
        {/* Search */}
        <View style={s.searchBox}>
          <MaterialIcons name="search" size={18} color="#94a3b8" />
          <TextInput
            placeholder="Join with a code or link..."
            placeholderTextColor="#64748b"
            style={s.searchInput}
          />
        </View>

        {/* Action Grid */}
        <View style={s.actionGrid}>
          <TouchableOpacity style={s.actionCard} onPress={() => Alert.alert('Coming Soon', 'Meetings feature coming soon')}>
            <View style={[s.iconWrap, { backgroundColor: 'rgba(59,130,246,0.2)' }]}>
              <MaterialIcons name="video-call" size={24} color="#3b82f6" />
            </View>
            <View>
              <Text style={s.actionTitle}>New Meeting</Text>
              <Text style={s.actionSub}>Start an instant meeting</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity style={s.actionCard} onPress={() => Alert.alert('Coming Soon', 'Meetings feature coming soon')}>
            <View style={[s.iconWrap, { backgroundColor: 'rgba(16,185,129,0.2)' }]}>
              <MaterialIcons name="calendar-month" size={24} color="#10b981" />
            </View>
            <View>
              <Text style={s.actionTitle}>Schedule</Text>
              <Text style={s.actionSub}>Plan ahead</Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* Upcoming */}
        <View style={s.sectionHead}>
          <Text style={s.sectionTitle}>Upcoming Meetings</Text>
          <TouchableOpacity><Text style={s.seeAll}>See all</Text></TouchableOpacity>
        </View>

        {meetings.length === 0 ? (
          <Text style={{ color: '#64748b', textAlign: 'center', marginTop: 20 }}>No upcoming meetings</Text>
        ) : (
          meetings.map((meeting, i) => (
          <View key={meeting._id || i} style={[s.meetingCard, { marginBottom: 12 }]}>
            <View style={s.meetingCardTop}>
              <View style={s.dateBox}>
                <Text style={s.dateMonth}>{new Date(meeting.startTime || Date.now()).toLocaleString('default', { month: 'short' }).toUpperCase()}</Text>
                <Text style={s.dateDay}>{new Date(meeting.startTime || Date.now()).getDate()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.meetingTitle}>{meeting.title}</Text>
                <Text style={s.meetingTime}>
                  {new Date(meeting.startTime || Date.now()).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                </Text>
              </View>
            </View>
            <View style={s.meetingCardBottom}>
              <View style={s.avatars}>
                <View style={[s.avatar, { backgroundColor: '#3b82f6', zIndex: 3 }]}><Text style={s.avatarText}>Host</Text></View>
              </View>
              <TouchableOpacity style={s.joinBtn} onPress={() => Alert.alert('Coming Soon', 'Meetings feature coming soon')}>
                <Text style={s.joinBtnText}>Join Now</Text>
              </TouchableOpacity>
            </View>
          </View>
          ))
        )}

      </ScrollView>
      )}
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
    paddingHorizontal: 20, paddingBottom: 14,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 12 : 12,
    backgroundColor: '#090d16',
  },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#ffffff' },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, ...GLASS,
    alignItems: 'center', justifyContent: 'center'
  },
  content: { padding: 16, gap: 20 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    ...GLASS, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12,
  },
  searchInput: { flex: 1, color: '#ffffff', fontSize: 14 },
  actionGrid: { flexDirection: 'row', gap: 12 },
  actionCard: {
    flex: 1, ...GLASS, borderRadius: 20, padding: 16, gap: 12
  },
  iconWrap: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  actionTitle: { color: '#ffffff', fontWeight: 'bold', fontSize: 14 },
  actionSub: { color: '#64748b', fontSize: 11, marginTop: 4 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { color: '#e2e8f0', fontSize: 14, fontWeight: 'bold' },
  seeAll: { color: '#3b82f6', fontSize: 12, fontWeight: 'bold' },
  meetingCard: { ...GLASS, borderRadius: 20, padding: 16 },
  meetingCardTop: { flexDirection: 'row', gap: 14, marginBottom: 16 },
  dateBox: {
    width: 50, height: 50, borderRadius: 12,
    backgroundColor: 'rgba(168,85,247,0.15)',
    borderWidth: 1, borderColor: 'rgba(168,85,247,0.3)',
    alignItems: 'center', justifyContent: 'center'
  },
  dateMonth: { color: '#c084fc', fontSize: 10, fontWeight: 'bold' },
  dateDay: { color: '#ffffff', fontSize: 16, fontWeight: 'bold' },
  meetingTitle: { color: '#ffffff', fontSize: 15, fontWeight: 'bold' },
  meetingTime: { color: '#64748b', fontSize: 12, marginTop: 4 },
  meetingCardBottom: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)', paddingTop: 16
  },
  avatars: { flexDirection: 'row' },
  avatar: {
    width: 28, height: 28, borderRadius: 14,
    borderWidth: 1.5, borderColor: '#090d16',
    alignItems: 'center', justifyContent: 'center'
  },
  avatarText: { color: '#ffffff', fontSize: 9, fontWeight: 'bold' },
  moreAvatar: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: '#1e293b', borderWidth: 1.5, borderColor: '#090d16',
    alignItems: 'center', justifyContent: 'center'
  },
  moreText: { color: '#94a3b8', fontSize: 9, fontWeight: 'bold' },
  joinBtn: {
    backgroundColor: '#2563eb', paddingHorizontal: 16, paddingVertical: 8,
    borderRadius: 12,
  },
  joinBtnText: { color: '#ffffff', fontSize: 12, fontWeight: 'bold' }
});
