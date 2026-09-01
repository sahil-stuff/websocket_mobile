import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView, Image, Alert,
  StyleSheet, Platform, StatusBar, ActivityIndicator, KeyboardAvoidingView
} from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';

export default function EventsDiscoverScreen() {
  const router = useRouter();
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axiosClient.get('/location/nearby-events')
      .then((res) => {
        setEvents(res.data.data || res.data || []);
      })
      .catch((err) => {
        console.error('Error fetching events', err);
        Alert.alert('Error', 'Could not fetch events');
        setEvents([]);
      })
      .finally(() => setLoading(false));
  }, []);

  const featured = events.length > 0 ? events[0] : null;
  const trending = events.length > 1 ? events.slice(1) : [];

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      {/* Header */}
      <View style={s.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => router.back()} style={s.iconBtn}>
            <MaterialIcons name="arrow-back" size={20} color="#cbd5e1" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Events</Text>
        </View>
        <TouchableOpacity style={s.createBtn} onPress={() => router.push('/events/create' as any)}>
          <MaterialIcons name="add" size={16} color="#ffffff" />
          <Text style={s.createBtnText}>Create</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color="#f59e0b" />
        </View>
      ) : (
      <ScrollView contentContainerStyle={s.content}>
        
        {/* Search & Filter */}
        <View style={s.searchRow}>
          <View style={s.searchBox}>
            <MaterialIcons name="search" size={18} color="#94a3b8" />
            <TextInput
              placeholder="Search events..."
              placeholderTextColor="#64748b"
              style={s.searchInput}
            />
          </View>
          <TouchableOpacity style={s.filterBtn} onPress={() => console.log('Filter tapped')}>
            <MaterialIcons name="tune" size={20} color="#cbd5e1" />
          </TouchableOpacity>
        </View>

        {/* Featured Event */}
        {featured && (
        <View>
          <Text style={s.sectionTitle}>This Weekend</Text>
          <TouchableOpacity style={s.featuredCard} onPress={() => router.push(`/events/${featured._id}` as any)}>
            <View style={s.imageWrapper}>
              <Image 
                source={{ uri: featured.imageUrl || 'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?auto=format&fit=crop&q=80&w=800' }}
                style={s.featuredImage}
              />
              <View style={s.imageTag}>
                <Text style={s.imageTagText}>{featured.category || 'MUSIC'}</Text>
              </View>
            </View>
            <View style={s.featuredInfo}>
              <View style={s.dateCol}>
                <Text style={s.dateMonth}>{new Date(featured.date || Date.now()).toLocaleString('default', { month: 'short' })}</Text>
                <Text style={s.dateDay}>{new Date(featured.date || Date.now()).getDate()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.eventTitle}>{featured.title}</Text>
                <Text style={s.eventSub}>{featured.location?.address || 'Downtown'} • {new Date(featured.date || Date.now()).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</Text>
              </View>
            </View>
          </TouchableOpacity>
        </View>
        )}

        {/* Trending Events */}
        <View>
          <Text style={s.sectionTitle}>Trending Near You</Text>
          
          {trending.map((ev, i) => (
          <TouchableOpacity key={ev._id || i} style={[s.listCard, { marginBottom: 12 }]} onPress={() => router.push(`/events/${ev._id}` as any)}>
            <Image 
              source={{ uri: ev.imageUrl || 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&q=80&w=200' }}
              style={s.listImage}
            />
            <View style={s.listInfo}>
              <Text style={s.listTitle}>{ev.title}</Text>
              <View style={s.listMeta}>
                <MaterialIcons name="calendar-today" size={12} color="#f59e0b" />
                <Text style={s.listMetaTextActive}>
                  {new Date(ev.date || Date.now()).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}
                </Text>
              </View>
              <View style={s.listMeta}>
                <MaterialIcons name="group" size={12} color="#94a3b8" />
                <Text style={s.listMetaText}>{ev.attendees?.length || 0} going</Text>
              </View>
            </View>
            <TouchableOpacity style={s.saveBtn} onPress={(e) => { e.stopPropagation(); axiosClient.post(ENDPOINTS.EVENTS.RSVP(ev._id)).then(() => Alert.alert('Saved!')).catch(() => Alert.alert('Error')); }}>
              <MaterialIcons name="bookmark-border" size={16} color="#cbd5e1" />
            </TouchableOpacity>
          </TouchableOpacity>
          ))}
          
        </View>

      </ScrollView>
      )}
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
    ...GLASS, borderTopWidth: 0, borderLeftWidth: 0, borderRightWidth: 0,
  },
  iconBtn: {
    width: 40, height: 40, borderRadius: 20, ...GLASS,
    alignItems: 'center', justifyContent: 'center'
  },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#ffffff' },
  createBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#f59e0b', paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 12,
  },
  createBtnText: { color: '#ffffff', fontSize: 12, fontWeight: 'bold' },
  content: { padding: 16, gap: 24, paddingBottom: 40 },
  searchRow: { flexDirection: 'row', gap: 12 },
  searchBox: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10,
    ...GLASS, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12,
  },
  searchInput: { flex: 1, color: '#ffffff', fontSize: 14 },
  filterBtn: {
    width: 48, height: 48, borderRadius: 16, ...GLASS,
    alignItems: 'center', justifyContent: 'center'
  },
  sectionTitle: { color: '#e2e8f0', fontSize: 14, fontWeight: 'bold', marginBottom: 12, paddingHorizontal: 4 },
  featuredCard: { ...GLASS, borderRadius: 24, padding: 12, borderColor: 'rgba(245,158,11,0.3)' },
  imageWrapper: { width: '100%', height: 160, borderRadius: 16, overflow: 'hidden', marginBottom: 12 },
  featuredImage: { width: '100%', height: '100%' },
  imageTag: {
    position: 'absolute', top: 12, right: 12,
    backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)'
  },
  imageTagText: { color: '#ffffff', fontSize: 10, fontWeight: 'bold' },
  featuredInfo: { flexDirection: 'row', gap: 16, paddingHorizontal: 8, paddingBottom: 8 },
  dateCol: { alignItems: 'center' },
  dateMonth: { color: '#f59e0b', fontSize: 11, fontWeight: 'bold', letterSpacing: 1, textTransform: 'uppercase' },
  dateDay: { color: '#ffffff', fontSize: 20, fontWeight: 'bold' },
  eventTitle: { color: '#ffffff', fontSize: 16, fontWeight: 'bold' },
  eventSub: { color: '#94a3b8', fontSize: 12, marginTop: 4 },
  listCard: {
    ...GLASS, borderRadius: 16, padding: 16,
    flexDirection: 'row', alignItems: 'center', gap: 16
  },
  listImage: { width: 64, height: 64, borderRadius: 12 },
  listInfo: { flex: 1, gap: 4 },
  listTitle: { color: '#ffffff', fontSize: 14, fontWeight: 'bold' },
  listMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  listMetaTextActive: { color: '#f59e0b', fontSize: 12, fontWeight: '500' },
  listMetaText: { color: '#94a3b8', fontSize: 12 },
  saveBtn: {
    width: 32, height: 32, borderRadius: 16, ...GLASS,
    alignItems: 'center', justifyContent: 'center'
  }
});
