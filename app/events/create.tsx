import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, SafeAreaView, ScrollView, Switch } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { eventsApi } from '../../src/services/locationApi';
import { useToast } from '../../src/context/ToastContext';

const CATEGORIES = ['Social', 'Music', 'Tech', 'Sports', 'Food', 'Art'];

export default function CreateEventScreen() {
  const router = useRouter();
  const { showSuccess, showError } = useToast();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);

  // Form Data
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [duration, setDuration] = useState('');
  const [venue, setVenue] = useState('');
  const [address, setAddress] = useState('');
  const [capacity, setCapacity] = useState('');
  const [price, setPrice] = useState('');
  const [isFree, setIsFree] = useState(true);

  const handleNext = () => {
    if (step < 5) setStep(step + 1);
  };

  const handleBack = () => {
    if (step > 1) setStep(step - 1);
    else router.back();
  };

  const parseDateTime = (dStr: string, tStr: string) => {
    try {
      let cleanDate = dStr.trim();
      let cleanTime = tStr.trim();

      // Default time to 12:00 if empty
      if (!cleanTime) cleanTime = '12:00';

      // Simple 12-hour format parser (e.g., "6 PM", "6:30 pm")
      const pmMatch = cleanTime.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i);
      if (pmMatch) {
        let hrs = parseInt(pmMatch[1], 10);
        const mins = pmMatch[2] ? parseInt(pmMatch[2], 10) : 0;
        const period = pmMatch[3].toLowerCase();
        if (period === 'pm' && hrs < 12) hrs += 12;
        if (period === 'am' && hrs === 12) hrs = 0;
        cleanTime = `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
      }

      const candidate = new Date(`${cleanDate}T${cleanTime}`);
      if (!isNaN(candidate.getTime())) {
        return candidate;
      }
      const dateOnly = new Date(cleanDate);
      if (!isNaN(dateOnly.getTime())) {
        return dateOnly;
      }
    } catch (_) {}
    return new Date(Date.now() + 24 * 60 * 60 * 1000); // Fallback: 24h from now
  };

  const handleSubmit = async () => {
    if (!title || !date || !address) {
      showError('Please fill all required fields');
      return;
    }
    try {
      setLoading(true);
      const startDateObj = parseDateTime(date, time);
      const startIso = startDateObj.toISOString();
      const durationMins = parseInt(duration) || 120;
      const endIso = new Date(startDateObj.getTime() + durationMins * 60 * 1000).toISOString();

      await eventsApi.create({
        title,
        description,
        category: category ? category.toLowerCase() : 'social',
        startDate: startIso,
        endDate: endIso,
        date: startIso,
        duration: durationMins,
        venue: venue || address,
        address: address,
        location: {
          name: venue || address,
          address: address,
          latitude: 28.6139,
          longitude: 77.2090,
        },
        capacity: parseInt(capacity) || undefined,
        isFree,
        ticketPrice: isFree ? 0 : parseFloat(price) || 0,
      });
      showSuccess('Event created successfully!');
      router.back();
    } catch (error: any) {
      console.error(error);
      showError(error.response?.data?.message || 'Failed to create event');
    } finally {
      setLoading(false);
    }
  };

  const renderStepContent = () => {
    switch (step) {
      case 1:
        return (
          <>
            <Text style={s.stepTitle}>Basics</Text>
            <TextInput style={s.input} placeholder="Event Title *" placeholderTextColor="#64748b" value={title} onChangeText={setTitle} />
            <TextInput style={[s.input, { height: 100 }]} placeholder="Description" placeholderTextColor="#64748b" value={description} onChangeText={setDescription} multiline textAlignVertical="top" />
            <Text style={s.label}>Category</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipScroll}>
              {CATEGORIES.map(cat => (
                <TouchableOpacity key={cat} onPress={() => setCategory(cat)} style={[s.chip, category === cat && s.chipActive]}>
                  <Text style={[s.chipText, category === cat && s.chipTextActive]}>{cat}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </>
        );
      case 2:
        return (
          <>
            <Text style={s.stepTitle}>When</Text>
            <TextInput style={s.input} placeholder="Date (YYYY-MM-DD) *" placeholderTextColor="#64748b" value={date} onChangeText={setDate} />
            <TextInput style={s.input} placeholder="Time (HH:MM)" placeholderTextColor="#64748b" value={time} onChangeText={setTime} />
            <TextInput style={s.input} placeholder="Duration (mins)" placeholderTextColor="#64748b" value={duration} onChangeText={setDuration} keyboardType="numeric" />
          </>
        );
      case 3:
        return (
          <>
            <Text style={s.stepTitle}>Where</Text>
            <TextInput style={s.input} placeholder="Venue Name" placeholderTextColor="#64748b" value={venue} onChangeText={setVenue} />
            <TextInput style={s.input} placeholder="Address *" placeholderTextColor="#64748b" value={address} onChangeText={setAddress} />
          </>
        );
      case 4:
        return (
          <>
            <Text style={s.stepTitle}>Details</Text>
            <TextInput style={s.input} placeholder="Capacity (optional)" placeholderTextColor="#64748b" value={capacity} onChangeText={setCapacity} keyboardType="numeric" />
            <View style={s.row}>
              <Text style={s.label}>Free Event</Text>
              <Switch value={isFree} onValueChange={setIsFree} trackColor={{ false: '#334155', true: '#0d59f2' }} />
            </View>
            {!isFree && (
              <TextInput style={s.input} placeholder="Ticket Price ($)" placeholderTextColor="#64748b" value={price} onChangeText={setPrice} keyboardType="numeric" />
            )}
          </>
        );
      case 5:
        return (
          <ScrollView>
            <Text style={s.stepTitle}>Review & Publish</Text>
            <View style={s.reviewCard}>
              <Text style={s.reviewTitle}>{title || 'Untitled Event'}</Text>
              <Text style={s.reviewText}>📅 {date || 'No date'} at {time || 'No time'}</Text>
              <Text style={s.reviewText}>📍 {venue ? `${venue}, ` : ''}{address || 'No location'}</Text>
              <Text style={s.reviewText}>🏷️ {category || 'No category'}</Text>
              <Text style={s.reviewText}>👥 {capacity || 'Unlimited'} • 💵 {isFree ? 'Free' : `$${price}`}</Text>
            </View>
          </ScrollView>
        );
    }
  };

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <TouchableOpacity onPress={handleBack}>
          <MaterialIcons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Step {step} of 5</Text>
        <View style={{ width: 24 }} />
      </View>
      
      <View style={s.progressContainer}>
        {[1, 2, 3, 4, 5].map((i) => (
          <View key={i} style={[s.progressDot, step >= i && s.progressDotActive]} />
        ))}
      </View>

      <View style={s.content}>
        {renderStepContent()}
      </View>

      <View style={s.footer}>
        {step < 5 ? (
          <TouchableOpacity style={s.btnPrimary} onPress={handleNext}>
            <Text style={s.btnTextPrimary}>Next</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={[s.btnPrimary, { backgroundColor: '#10b981' }]} onPress={handleSubmit} disabled={loading}>
            <Text style={s.btnTextPrimary}>{loading ? 'Publishing...' : 'Publish Event'}</Text>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#090d16' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
  headerTitle: { color: '#94a3b8', fontSize: 16, fontWeight: 'bold' },
  progressContainer: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 20 },
  progressDot: { width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.1)' },
  progressDotActive: { backgroundColor: '#0d59f2' },
  content: { flex: 1, paddingHorizontal: 20 },
  stepTitle: { fontSize: 24, fontWeight: 'bold', color: '#fff', marginBottom: 20 },
  label: { color: '#cbd5e1', fontSize: 14, marginBottom: 8, fontWeight: '500' },
  input: { backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', padding: 16, borderRadius: 12, color: '#fff', marginBottom: 16, fontSize: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  chipScroll: { maxHeight: 50, marginBottom: 16 },
  chip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.05)', marginRight: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  chipActive: { backgroundColor: 'rgba(13, 89, 242, 0.2)', borderColor: '#0d59f2' },
  chipText: { color: '#94a3b8', fontWeight: '500' },
  chipTextActive: { color: '#0d59f2' },
  footer: { padding: 20, paddingBottom: 40 },
  btnPrimary: { backgroundColor: '#0d59f2', padding: 16, borderRadius: 12, alignItems: 'center' },
  btnTextPrimary: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  reviewCard: { backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 16, padding: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', gap: 12 },
  reviewTitle: { color: '#fff', fontSize: 20, fontWeight: 'bold', marginBottom: 8 },
  reviewText: { color: '#cbd5e1', fontSize: 15 },
});
