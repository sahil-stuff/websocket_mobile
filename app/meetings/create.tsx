import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, SafeAreaView } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { axiosClient } from '../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../src/core/api/endpoints';

export default function CreateMeetingScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);

  const handleCreate = async () => {
    if (!name.trim()) return Alert.alert('Error', 'Meeting name is required');
    setLoading(true);
    try {
      const res = await axiosClient.post(ENDPOINTS.MEETINGS.CREATE, {
        name: name.trim(),
        description: description.trim(),
        isPublic: true,
        type: 'meeting'
      });
      if (res.data.success) {
        const meetingCode = res.data.data.meeting.uniqueCode;
        router.replace(`/meetings/room/${meetingCode}`);
      } else {
        Alert.alert('Error', res.data.message || 'Failed to create meeting');
      }
    } catch (err: any) {
      console.error(err);
      Alert.alert('Error', err.response?.data?.message || 'Network error');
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

      <View style={s.content}>
        <Text style={s.label}>Meeting Name</Text>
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
          style={[s.input, { height: 100 }]}
          multiline
        />

        <TouchableOpacity style={s.btn} onPress={handleCreate} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Start Meeting</Text>}
        </TouchableOpacity>
      </View>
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
  btnText: { color: '#fff', fontSize: 16, fontWeight: 'bold' }
});
