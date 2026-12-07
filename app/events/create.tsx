import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, SafeAreaView,
  ScrollView, Switch, Modal, ActivityIndicator
} from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { eventsApi } from '../../src/services/locationApi';
import { useToast } from '../../src/context/ToastContext';
import { LeafletMapView } from '../../src/components/map/LeafletMapView';
import * as Location from 'expo-location';

const CATEGORIES = ['Social', 'Music', 'Tech', 'Sports', 'Food', 'Art'];
const TIME_PRESETS = ['10:00 AM', '02:00 PM', '06:00 PM', '08:00 PM'];

export default function CreateEventScreen() {
  const router = useRouter();
  const { showSuccess, showError, showInfo } = useToast();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);

  // Form Data
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Social');
  
  // Date & Time Picker States
  const [eventDate, setEventDate] = useState<Date>(new Date(Date.now() + 86400000));
  const [eventTimeStr, setEventTimeStr] = useState('06:00 PM');
  const [durationValue, setDurationValue] = useState('2');
  const [durationUnit, setDurationUnit] = useState<'hours' | 'mins'>('hours');
  
  const [showDatePickerModal, setShowDatePickerModal] = useState(false);
  const [showTimePickerModal, setShowTimePickerModal] = useState(false);

  // Venue & Map Location State
  const [venue, setVenue] = useState('');
  const [address, setAddress] = useState('');
  const [venueCoords, setVenueCoords] = useState<{ latitude: number; longitude: number }>({
    latitude: 28.6139,
    longitude: 77.2090,
  });
  const [currentLoc, setCurrentLoc] = useState<{ latitude: number; longitude: number } | null>(null);
  const [geocoding, setGeocoding] = useState(false);

  // Additional Details
  const [capacity, setCapacity] = useState('');
  const [price, setPrice] = useState('');
  const [isFree, setIsFree] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const loc = await Location.getCurrentPositionAsync({});
          const coords = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
          setCurrentLoc(coords);
          setVenueCoords(coords);
        }
      } catch (e) {}
    })();
  }, []);

  const handleNext = () => {
    if (step === 1 && !title.trim()) {
      showError('Please enter an event title.');
      return;
    }
    if (step < 5) setStep(step + 1);
  };

  const handleBack = () => {
    if (step > 1) setStep(step - 1);
    else router.back();
  };

  // Reverse Geocode Coords into Address
  const handleMapPinSelect = async (coords: { latitude: number; longitude: number }) => {
    setVenueCoords(coords);
    try {
      setGeocoding(true);
      const res = await Location.reverseGeocodeAsync(coords);
      if (res && res.length > 0) {
        const item = res[0];
        const formattedVenue = item.name || item.street || 'Selected Venue';
        const formattedAddress = [item.streetNumber, item.street, item.subregion, item.city, item.postalCode].filter(Boolean).join(', ');
        setVenue(formattedVenue);
        setAddress(formattedAddress || `${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}`);
      }
    } catch (e) {
      setAddress(`${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}`);
    } finally {
      setGeocoding(false);
    }
  };

  const useCurrentLocationAsVenue = async () => {
    if (currentLoc) {
      handleMapPinSelect(currentLoc);
      showSuccess('Using your current location for venue');
    } else {
      showError('Current location unavailable.');
    }
  };

  const handleSubmit = async () => {
    const finalAddress = address.trim() || venue.trim() || `${venueCoords.latitude.toFixed(4)}, ${venueCoords.longitude.toFixed(4)}`;
    if (!title.trim()) {
      showError('Please enter an event title');
      return;
    }
    try {
      setLoading(true);
      
      // Calculate start and end ISO dates
      const [timePart, period] = eventTimeStr.split(' ');
      let [hrs, mins] = (timePart || '06:00').split(':').map(Number);
      if (period === 'PM' && hrs < 12) hrs += 12;
      if (period === 'AM' && hrs === 12) hrs = 0;

      const startDateObj = new Date(eventDate);
      startDateObj.setHours(hrs || 18, mins || 0, 0, 0);

      const numVal = parseFloat(durationValue) || 2;
      const totalMinutes = durationUnit === 'hours' ? Math.round(numVal * 60) : Math.round(numVal);
      const endDateObj = new Date(startDateObj.getTime() + totalMinutes * 60 * 1000);

      await eventsApi.create({
        title,
        description,
        category: category ? category.toLowerCase() : 'social',
        startDate: startDateObj.toISOString(),
        endDate: endDateObj.toISOString(),
        date: startDateObj.toISOString(),
        duration: totalMinutes,
        venue: venue || finalAddress,
        address: finalAddress,
        location: {
          name: venue || finalAddress,
          address: finalAddress,
          coordinates: [venueCoords.longitude, venueCoords.latitude],
          latitude: venueCoords.latitude,
          longitude: venueCoords.longitude,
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
            <Text style={s.stepTitle}>Event Basics</Text>
            <Text style={s.label}>Event Title *</Text>
            <TextInput style={s.input} placeholder="e.g. Summer Music Jam" placeholderTextColor="#64748b" value={title} onChangeText={setTitle} />
            
            <Text style={s.label}>Description</Text>
            <TextInput style={[s.input, { height: 100 }]} placeholder="What is this event about?" placeholderTextColor="#64748b" value={description} onChangeText={setDescription} multiline textAlignVertical="top" />
            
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
          <ScrollView showsVerticalScrollIndicator={false}>
            <Text style={s.stepTitle}>When is it happening?</Text>
            
            {/* Modern Date Selection Card */}
            <Text style={s.label}>Event Date *</Text>
            <TouchableOpacity style={s.pickerCard} onPress={() => setShowDatePickerModal(true)}>
              <MaterialIcons name="event" size={22} color="#38bdf8" />
              <Text style={s.pickerCardValue}>{eventDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</Text>
              <MaterialIcons name="arrow-drop-down" size={24} color="#94a3b8" />
            </TouchableOpacity>

            {/* Quick Date Presets */}
            <View style={s.presetRow}>
              {[
                { label: 'Tomorrow', offset: 1 },
                { label: 'This Sat', offset: (6 - new Date().getDay() + 7) % 7 || 7 },
                { label: 'Next Fri', offset: (5 - new Date().getDay() + 7) % 7 || 7 },
              ].map((p) => (
                <TouchableOpacity
                  key={p.label}
                  style={s.presetChip}
                  onPress={() => {
                    const d = new Date();
                    d.setDate(d.getDate() + p.offset);
                    setEventDate(d);
                  }}
                >
                  <Text style={s.presetChipText}>{p.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Modern Time Selection Card */}
            <Text style={[s.label, { marginTop: 16 }]}>Start Time *</Text>
            <TouchableOpacity style={s.pickerCard} onPress={() => setShowTimePickerModal(true)}>
              <MaterialIcons name="access-time" size={22} color="#38bdf8" />
              <Text style={s.pickerCardValue}>{eventTimeStr}</Text>
              <MaterialIcons name="arrow-drop-down" size={24} color="#94a3b8" />
            </TouchableOpacity>

            {/* Quick Time Presets */}
            <View style={s.presetRow}>
              {TIME_PRESETS.map((t) => (
                <TouchableOpacity key={t} style={[s.presetChip, eventTimeStr === t && s.presetChipActive]} onPress={() => setEventTimeStr(t)}>
                  <Text style={[s.presetChipText, eventTimeStr === t && { color: '#fff' }]}>{t}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Duration Selector with Unit Toggle */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, marginBottom: 8 }}>
              <Text style={s.label}>Duration</Text>
              <View style={s.unitSegmentContainer}>
                <TouchableOpacity style={[s.unitSegmentBtn, durationUnit === 'hours' && s.unitSegmentBtnActive]} onPress={() => setDurationUnit('hours')}>
                  <Text style={[s.unitSegmentText, durationUnit === 'hours' && s.unitSegmentTextActive]}>Hours (hrs)</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[s.unitSegmentBtn, durationUnit === 'mins' && s.unitSegmentBtnActive]} onPress={() => setDurationUnit('mins')}>
                  <Text style={[s.unitSegmentText, durationUnit === 'mins' && s.unitSegmentTextActive]}>Mins (mins)</Text>
                </TouchableOpacity>
              </View>
            </View>

            <TextInput
              style={s.input}
              placeholder={`Enter duration in ${durationUnit}`}
              placeholderTextColor="#64748b"
              value={durationValue}
              onChangeText={setDurationValue}
              keyboardType="numeric"
            />
          </ScrollView>
        );
      case 3:
        return (
          <ScrollView showsVerticalScrollIndicator={false}>
            <Text style={s.stepTitle}>Where is the Venue?</Text>

            {/* Interactive Map Picker & Current Location Pointer */}
            <View style={s.mapPickerContainer}>
              <LeafletMapView
                region={{ latitude: venueCoords.latitude, longitude: venueCoords.longitude, latitudeDelta: 0.01, longitudeDelta: 0.01 }}
                currentLocation={currentLoc}
                markers={[{
                  id: 'venue-pin',
                  latitude: venueCoords.latitude,
                  longitude: venueCoords.longitude,
                  title: venue || 'Event Venue',
                  type: 'event',
                }]}
                onMarkerPress={() => {}}
                onLongPress={handleMapPinSelect}
              />

              <TouchableOpacity style={s.useCurrentLocBtn} onPress={useCurrentLocationAsVenue}>
                <MaterialIcons name="my-location" size={18} color="#38bdf8" />
                <Text style={s.useCurrentLocText}>Use Current Location</Text>
              </TouchableOpacity>
            </View>

            {geocoding && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 }}>
                <ActivityIndicator size="small" color="#38bdf8" />
                <Text style={{ color: '#38bdf8', fontSize: 12 }}>Reverse geocoding pin position...</Text>
              </View>
            )}

            <Text style={s.label}>Venue Name</Text>
            <TextInput style={s.input} placeholder="e.g. Royal Palace Hall" placeholderTextColor="#64748b" value={venue} onChangeText={setVenue} />
            
            <Text style={s.label}>Address *</Text>
            <TextInput style={s.input} placeholder="Street, City, Area" placeholderTextColor="#64748b" value={address} onChangeText={setAddress} />
          </ScrollView>
        );
      case 4:
        return (
          <>
            <Text style={s.stepTitle}>Capacity & Pricing</Text>
            <Text style={s.label}>Capacity (Max Attendees)</Text>
            <TextInput style={s.input} placeholder="Leave empty for unlimited" placeholderTextColor="#64748b" value={capacity} onChangeText={setCapacity} keyboardType="numeric" />
            
            <View style={s.row}>
              <Text style={s.label}>Free Event</Text>
              <Switch value={isFree} onValueChange={setIsFree} trackColor={{ false: '#334155', true: '#0d59f2' }} />
            </View>
            
            {!isFree && (
              <>
                <Text style={s.label}>Ticket Price ($)</Text>
                <TextInput style={s.input} placeholder="0.00" placeholderTextColor="#64748b" value={price} onChangeText={setPrice} keyboardType="numeric" />
              </>
            )}
          </>
        );
      case 5:
        return (
          <ScrollView>
            <Text style={s.stepTitle}>Review & Publish</Text>
            <View style={s.reviewCard}>
              <Text style={s.reviewTitle}>{title || 'Untitled Event'}</Text>
              <Text style={s.reviewText}>📅 {eventDate.toLocaleDateString()} at {eventTimeStr}</Text>
              <Text style={s.reviewText}>⌛ Duration: {durationValue} {durationUnit}</Text>
              <Text style={s.reviewText}>📍 {venue ? `${venue}, ` : ''}{address || venue || 'Current Location'}</Text>
              <Text style={s.reviewText}>🏷️ {category || 'Social'}</Text>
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
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnTextPrimary}>Publish Event</Text>}
          </TouchableOpacity>
        )}
      </View>

      {/* Date Picker Modal */}
      <Modal visible={showDatePickerModal} transparent animationType="fade">
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Select Event Date</Text>
            <ScrollView style={{ maxHeight: 200 }}>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((offset) => {
                const d = new Date();
                d.setDate(d.getDate() + offset);
                return (
                  <TouchableOpacity
                    key={offset}
                    style={s.modalRow}
                    onPress={() => {
                      setEventDate(d);
                      setShowDatePickerModal(false);
                    }}
                  >
                    <MaterialIcons name="event" size={20} color="#38bdf8" />
                    <Text style={s.modalRowText}>{d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <TouchableOpacity style={s.modalCloseBtn} onPress={() => setShowDatePickerModal(false)}>
              <Text style={{ color: '#fff', fontWeight: 'bold' }}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Time Picker Modal */}
      <Modal visible={showTimePickerModal} transparent animationType="fade">
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Select Start Time</Text>
            {['09:00 AM', '11:00 AM', '02:00 PM', '04:00 PM', '06:00 PM', '08:00 PM', '10:00 PM'].map((t) => (
              <TouchableOpacity
                key={t}
                style={s.modalRow}
                onPress={() => {
                  setEventTimeStr(t);
                  setShowTimePickerModal(false);
                }}
              >
                <MaterialIcons name="access-time" size={20} color="#38bdf8" />
                <Text style={s.modalRowText}>{t}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity style={s.modalCloseBtn} onPress={() => setShowTimePickerModal(false)}>
              <Text style={{ color: '#fff', fontWeight: 'bold' }}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
  pickerCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    padding: 16, borderRadius: 12, marginBottom: 12,
  },
  pickerCardValue: { flex: 1, color: '#fff', fontSize: 16, fontWeight: '600' },
  presetRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  presetChip: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)'
  },
  presetChipActive: { backgroundColor: '#0284c7', borderColor: '#38bdf8' },
  presetChipText: { color: '#94a3b8', fontSize: 12, fontWeight: '600' },
  unitSegmentContainer: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 10, padding: 2 },
  unitSegmentBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  unitSegmentBtnActive: { backgroundColor: '#0284c7' },
  unitSegmentText: { color: '#94a3b8', fontSize: 12, fontWeight: '600' },
  unitSegmentTextActive: { color: '#fff', fontWeight: 'bold' },
  mapPickerContainer: {
    height: 180, borderRadius: 16, overflow: 'hidden', marginBottom: 16,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', position: 'relative'
  },
  useCurrentLocBtn: {
    position: 'absolute', bottom: 10, right: 10,
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: '#0f172a', paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 14, borderWidth: 1, borderColor: 'rgba(56,189,248,0.3)',
  },
  useCurrentLocText: { color: '#38bdf8', fontSize: 12, fontWeight: 'bold' },
  footer: { padding: 20, paddingBottom: 40 },
  btnPrimary: { backgroundColor: '#0d59f2', padding: 16, borderRadius: 12, alignItems: 'center' },
  btnTextPrimary: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  reviewCard: { backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 16, padding: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', gap: 12 },
  reviewTitle: { color: '#fff', fontSize: 20, fontWeight: 'bold', marginBottom: 8 },
  reviewText: { color: '#cbd5e1', fontSize: 15 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#0f172a', borderRadius: 20, padding: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#fff', marginBottom: 16 },
  modalRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  modalRowText: { color: '#fff', fontSize: 16, fontWeight: '500' },
  modalCloseBtn: { marginTop: 16, backgroundColor: '#0d59f2', padding: 12, borderRadius: 12, alignItems: 'center' },
});
