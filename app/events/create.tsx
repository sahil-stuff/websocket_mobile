import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, SafeAreaView, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { axiosClient } from '../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../src/core/api/endpoints';

export default function CreateEventScreen() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('');
  const [location, setLocation] = useState('');
  const [loading, setLoading] = useState(false);

  const handleCreate = async () => {
    if (!title) return Alert.alert('Error', 'Title is required');
    try {
      setLoading(true);
      await axiosClient.post(ENDPOINTS.EVENTS.CREATE, {
        title,
        description,
        date: new Date(date || Date.now()).toISOString(),
        location: { address: location || 'TBD', coordinates: [0,0] }
      });
      Alert.alert('Success', 'Event created!');
      router.back();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to create event');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <MaterialIcons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Create Event</Text>
        <View style={{ width: 24 }} />
      </View>
      <View style={s.form}>
        <TextInput style={s.input} placeholder="Event Title" placeholderTextColor="#64748b" value={title} onChangeText={setTitle} />
        <TextInput style={s.input} placeholder="Description" placeholderTextColor="#64748b" value={description} onChangeText={setDescription} multiline />
        <TextInput style={s.input} placeholder="Date (YYYY-MM-DD)" placeholderTextColor="#64748b" value={date} onChangeText={setDate} />
        <TextInput style={s.input} placeholder="Location" placeholderTextColor="#64748b" value={location} onChangeText={setLocation} />
        <TouchableOpacity style={s.btn} onPress={handleCreate} disabled={loading}>
          <Text style={s.btnText}>{loading ? 'Creating...' : 'Create Event'}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#090d16' },
  header: { flexDirection: 'row', justifyContent: 'space-between', padding: 16 },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  form: { padding: 16, gap: 16 },
  input: { backgroundColor: 'rgba(255,255,255,0.05)', padding: 16, borderRadius: 12, color: '#fff' },
  btn: { backgroundColor: '#f59e0b', padding: 16, borderRadius: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: 'bold' },
});
