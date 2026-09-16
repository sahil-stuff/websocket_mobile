import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, ActivityIndicator, TouchableOpacity, Image } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { eventsApi } from '../../src/services/locationApi';
import { MaterialIcons } from '@expo/vector-icons';
import { useToast } from '../../src/context/ToastContext';

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { showSuccess, showError } = useToast();
  const [event, setEvent] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchEvent();
  }, [id]);

  const fetchEvent = async () => {
    try {
      const res = await eventsApi.getById(id as string);
      setEvent(res.data || res);
    } catch (err) {
      showError('Failed to load event details');
    } finally {
      setLoading(false);
    }
  };

  const handleRSVP = async () => {
    try {
      await eventsApi.rsvp(id as string);
      showSuccess('RSVP recorded!');
      fetchEvent();
    } catch (err) {
      showError('Could not RSVP');
    }
  };

  if (loading) return <SafeAreaView style={s.centered}><ActivityIndicator color="#f59e0b" /></SafeAreaView>;
  if (!event) return <SafeAreaView style={s.centered}><Text style={{color: '#fff'}}>Not found</Text></SafeAreaView>;

  return (
    <SafeAreaView style={s.container}>
      <Image source={{ uri: event.imageUrl || 'https://images.unsplash.com/photo-1540575467063-178a50c2df87' }} style={s.hero} />
      <TouchableOpacity style={s.backBtn} onPress={() => router.back()}>
        <MaterialIcons name="arrow-back" size={24} color="#fff" />
      </TouchableOpacity>
      
      <View style={s.content}>
        <Text style={s.title}>{event.title}</Text>
        <Text style={s.date}>{event.date ? new Date(event.date).toLocaleString() : 'Date TBA'}</Text>
        <Text style={s.desc}>{event.description || 'No description provided.'}</Text>
        
        <TouchableOpacity style={s.rsvpBtn} onPress={handleRSVP}>
          <Text style={s.rsvpText}>RSVP ({event.attendees?.length || 0} going)</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#090d16' },
  centered: { flex: 1, backgroundColor: '#090d16', justifyContent: 'center', alignItems: 'center' },
  hero: { width: '100%', height: 250 },
  backBtn: { position: 'absolute', top: 50, left: 20, backgroundColor: 'rgba(0,0,0,0.5)', padding: 8, borderRadius: 20 },
  content: { padding: 20, gap: 12 },
  title: { fontSize: 24, fontWeight: 'bold', color: '#fff' },
  date: { fontSize: 16, color: '#f59e0b' },
  desc: { fontSize: 14, color: '#cbd5e1', lineHeight: 22 },
  rsvpBtn: { backgroundColor: '#3b82f6', padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 20 },
  rsvpText: { color: '#fff', fontWeight: 'bold' }
});
