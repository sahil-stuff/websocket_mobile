import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, TouchableOpacity, FlatList, Switch, ActivityIndicator, Alert, ScrollView, StyleSheet, Modal } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import * as ExpoLocation from 'expo-location';
import { eventsApi } from '../../../src/services/locationApi';
import { useToast } from '../../../src/context/ToastContext';
import { useUserProfileNavigation } from '../../../src/hooks/useUserProfileNavigation';

const CATEGORIES = [
  { id: 'all', label: 'All', icon: '🌟' },
  { id: 'social', label: 'Social', icon: '🍻' },
  { id: 'music', label: 'Music', icon: '🎵' },
  { id: 'tech', label: 'Tech', icon: '💻' },
  { id: 'sports', label: 'Sports', icon: '⚽' },
  { id: 'food', label: 'Food', icon: '🍔' },
  { id: 'art', label: 'Art', icon: '🎨' },
];

export default function EventsSubServiceScreen() {
  const [activeCategory, setActiveCategory] = useState('all');
  const [anonymousRsvp, setAnonymousRsvp] = useState(false);
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState<any | null>(null);

  const router = useRouter();
  const { navigateToProfile, resolveTarget } = useUserProfileNavigation();
  const { showSuccess, showError } = useToast();

  useEffect(() => {
    fetchEvents();
  }, [activeCategory]);

  useFocusEffect(
    useCallback(() => {
      fetchEvents();
    }, [activeCategory])
  );

  const fetchEvents = async () => {
    try {
      setLoading(true);
      const categoryParam = activeCategory === 'all' ? '' : activeCategory;
      let userLat: number | undefined;
      let userLng: number | undefined;
      try {
        const { status } = await ExpoLocation.getForegroundPermissionsAsync();
        if (status === 'granted') {
          const loc = await ExpoLocation.getLastKnownPositionAsync({});
          if (loc?.coords) {
            userLat = loc.coords.latitude;
            userLng = loc.coords.longitude;
          }
        }
      } catch (locErr) {
        console.warn('Could not read GPS coords for events:', locErr);
      }

      const res = await eventsApi.getNearby({
        lat: userLat,
        lng: userLng,
        radius: 50000,
        category: categoryParam,
      });
      const eventsList = res.data?.events || res.events || (Array.isArray(res.data) ? res.data : (Array.isArray(res) ? res : []));
      setEvents(eventsList);
    } catch (error) {
      console.error('Failed to fetch events:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleRsvp = async (eventId: string) => {
    try {
      await eventsApi.rsvp(eventId, anonymousRsvp);
      showSuccess('You have RSVPed to the event!');
      fetchEvents();
    } catch (error) {
      console.error('Failed to RSVP:', error);
      showError('Failed to RSVP');
    }
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
        <View>
          <Text style={styles.headerTitle}>🎉 Discover Events</Text>
          <Text style={styles.headerSubtitle}>Find what's happening near you</Text>
        </View>
        <TouchableOpacity
          onPress={() => router.push('/events/create' as any)}
          style={{ backgroundColor: '#0d59f2', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 6 }}
        >
          <MaterialIcons name="add" size={18} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 13 }}>Create</Text>
        </TouchableOpacity>
      </View>

      {/* Categories */}
      <View style={styles.categoriesContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
          {CATEGORIES.map(cat => (
            <TouchableOpacity
              key={cat.id}
              style={[styles.categoryChip, activeCategory === cat.id && styles.activeCategoryChip]}
              onPress={() => setActiveCategory(cat.id)}
            >
              <Text style={styles.categoryIcon}>{cat.icon}</Text>
              <Text style={[styles.categoryText, activeCategory === cat.id && styles.activeCategoryText]}>
                {cat.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* RSVP Toggle */}
      <View style={styles.rsvpToggleContainer}>
        <View>
          <Text style={styles.rsvpToggleTitle}>Anonymous RSVP</Text>
          <Text style={styles.rsvpToggleSubtitle}>Hide name in attendee list</Text>
        </View>
        <Switch
          value={anonymousRsvp}
          onValueChange={setAnonymousRsvp}
          trackColor={{ false: '#334155', true: '#0d59f2' }}
        />
      </View>

      {/* Events List */}
      {loading ? (
        <ActivityIndicator color="#0d59f2" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={events}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 100 }}
          keyExtractor={(item) => item._id || Math.random().toString()}
          ListEmptyComponent={<Text style={{ color: '#94a3b8', textAlign: 'center', marginTop: 40 }}>No events nearby</Text>}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <LinearGradient colors={['rgba(13, 89, 242, 0.2)', 'transparent']} style={styles.cardGradient} />
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => setSelectedEvent(item)}
                accessibilityRole="button"
                accessibilityLabel={`View details for ${item.title}`}
              >
                <Text style={styles.cardTitle}>{item.title}</Text>
                
                <View style={styles.cardRow}>
                  <MaterialIcons name="event" size={16} color="#94a3b8" />
                  <Text style={styles.cardRowText}>
                    {item.date ? new Date(item.date).toLocaleDateString() : 'TBD'}
                  </Text>
                </View>
                
                <View style={styles.cardRow}>
                  <MaterialIcons name="location-on" size={16} color="#94a3b8" />
                  <Text style={styles.cardRowText}>{item.location?.type || item.location?.address || 'Nearby Venue'}</Text>
                </View>

                <View style={styles.badgesRow}>
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{item.attendees?.length || 0} Attending</Text>
                  </View>
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>0.3 mi away</Text>
                  </View>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handleRsvp(item._id)}
                style={styles.rsvpButton}
              >
                <Text style={styles.rsvpButtonText}>
                  RSVP {anonymousRsvp ? '(Anonymous)' : ''}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        />
      )}

      {/* Selected Event Modal */}
      {selectedEvent && (
        <Modal visible animationType="slide" transparent onRequestClose={() => setSelectedEvent(null)}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle} numberOfLines={1}>{selectedEvent.title}</Text>
                <TouchableOpacity onPress={() => setSelectedEvent(null)} accessibilityRole="button" accessibilityLabel="Close">
                  <MaterialIcons name="close" size={24} color="#94a3b8" />
                </TouchableOpacity>
              </View>

              {/* Host Identity Row */}
              {(() => {
                const hostObj = selectedEvent.host || selectedEvent.creator;
                if (!hostObj) return null;

                let verifiedHandle: string | undefined;
                const rawHandle = hostObj.handle || hostObj.user?.handle;
                if (typeof rawHandle === 'string') {
                  const trimmed = rawHandle.trim().replace(/^@+/, '');
                  if (trimmed.length > 0 && /^[a-zA-Z0-9_.-]+$/.test(trimmed)) {
                    verifiedHandle = trimmed;
                  }
                }

                let verifiedId: string | undefined;
                const rawId = hostObj.user?._id || hostObj.userId || hostObj._id || hostObj.id;
                if (typeof rawId === 'string' && /^[a-fA-F0-9]{24}$/.test(rawId.trim())) {
                  verifiedId = rawId.trim();
                }

                const hostCandidate = verifiedHandle ? { handle: verifiedHandle, _id: verifiedId } : (verifiedId ? { _id: verifiedId } : null);
                const hostTarget = hostCandidate ? resolveTarget(hostCandidate) : null;
                const hostName = hostObj.displayName || hostObj.name || (verifiedHandle ? `@${verifiedHandle}` : 'Host');

                if (hostTarget && hostCandidate) {
                  return (
                    <TouchableOpacity
                      style={styles.hostRow}
                      onPress={() => {
                        setSelectedEvent(null);
                        navigateToProfile(hostCandidate, { rootStack: true });
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`View ${hostName}'s profile`}
                      activeOpacity={0.7}
                    >
                      <View style={styles.hostAvatar}>
                        <Text style={{ color: '#fff', fontWeight: 'bold' }}>{(hostName || 'H')[0].toUpperCase()}</Text>
                      </View>
                      <View style={{ flex: 1, marginLeft: 10 }}>
                        <Text style={{ color: '#38bdf8', fontWeight: 'bold', fontSize: 14 }}>
                          Hosted by {hostName}
                        </Text>
                        <Text style={{ color: '#94a3b8', fontSize: 12 }}>Verified Host · View Profile →</Text>
                      </View>
                      <MaterialIcons name="chevron-right" size={20} color="#94a3b8" />
                    </TouchableOpacity>
                  );
                }

                return (
                  <View style={styles.hostRow}>
                    <View style={styles.hostAvatar}>
                      <Text style={{ color: '#fff', fontWeight: 'bold' }}>{(hostName || 'H')[0].toUpperCase()}</Text>
                    </View>
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 14 }}>
                        Hosted by {hostName}
                      </Text>
                      <Text style={{ color: '#94a3b8', fontSize: 12 }}>Event Host</Text>
                    </View>
                  </View>
                );
              })()}

              <View style={styles.cardRow}>
                <MaterialIcons name="event" size={16} color="#94a3b8" />
                <Text style={styles.cardRowText}>
                  {selectedEvent.date ? new Date(selectedEvent.date).toLocaleDateString() : 'TBD'}
                </Text>
              </View>

              <View style={styles.cardRow}>
                <MaterialIcons name="location-on" size={16} color="#94a3b8" />
                <Text style={styles.cardRowText}>
                  {selectedEvent.location?.type || selectedEvent.location?.address || 'Nearby Venue'}
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => {
                  handleRsvp(selectedEvent._id);
                }}
                style={[styles.rsvpButton, { marginTop: 12 }]}
              >
                <Text style={styles.rsvpButtonText}>
                  RSVP {anonymousRsvp ? '(Anonymous)' : ''}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      )}

      {/* FAB */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => router.push('/events/create')}
      >
        <MaterialIcons name="add" size={28} color="#ffffff" />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#090d16' },
  header: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  headerTitle: { fontSize: 24, fontWeight: 'bold', color: '#ffffff' },
  headerSubtitle: { color: '#94a3b8', fontSize: 14, marginTop: 4 },
  categoriesContainer: { height: 50, marginBottom: 12 },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    marginRight: 8,
    height: 38,
  },
  activeCategoryChip: { backgroundColor: '#0d59f2', borderColor: '#0d59f2' },
  categoryIcon: { fontSize: 14, marginRight: 6 },
  categoryText: { color: '#94a3b8', fontSize: 13, fontWeight: '600' },
  activeCategoryText: { color: '#ffffff' },
  rsvpToggleContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    marginHorizontal: 16,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    marginBottom: 16,
  },
  rsvpToggleTitle: { color: '#ffffff', fontSize: 13, fontWeight: 'bold' },
  rsvpToggleSubtitle: { color: '#94a3b8', fontSize: 11 },
  card: {
    padding: 16,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    marginBottom: 16,
    overflow: 'hidden',
  },
  cardGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 60,
  },
  cardTitle: { color: '#ffffff', fontSize: 18, fontWeight: 'bold', marginBottom: 12 },
  cardRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  cardRowText: { color: '#cbd5e1', fontSize: 14, marginLeft: 8 },
  badgesRow: { flexDirection: 'row', gap: 8, marginTop: 4, marginBottom: 16 },
  badge: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: { color: '#94a3b8', fontSize: 12 },
  rsvpButton: {
    backgroundColor: '#0d59f2',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  rsvpButtonText: { color: '#ffffff', fontSize: 14, fontWeight: 'bold' },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#0d59f2',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 8,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#0f172a',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  modalTitle: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: 'bold',
    flex: 1,
    marginRight: 12,
  },
  hostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.04)',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    marginBottom: 8,
  },
  hostAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#0d59f2',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
