import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View, Text, TouchableOpacity, FlatList, Modal, TextInput,
  ActivityIndicator, StyleSheet, RefreshControl, Switch, ScrollView,
} from 'react-native';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { eventsApi } from '../../../src/services/locationApi';
import { useToast } from '../../../src/context/ToastContext';
import { ASTRA_MAP } from '../../../src/theme/astraMapTokens';

const CATEGORIES = ['all', 'music', 'tech', 'social', 'sports', 'food'] as const;

export function formatEventTime(item: any): string {
  const raw = item?.startDate || item?.startTime || item?.startsAt || item?.date;
  if (!raw) return 'Time TBA';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function formatEventVenue(item: any): string {
  if (typeof item?.venue === 'string' && item.venue.trim()) return item.venue.trim();
  if (typeof item?.location?.address === 'string' && item.location.address.trim()) return item.location.address.trim();
  if (typeof item?.location?.address?.formatted === 'string' && item.location.address.formatted.trim()) {
    return item.location.address.formatted.trim();
  }
  const coords = item?.location?.coordinates;
  if (Array.isArray(coords) && coords.length === 2) {
    return `${Number(coords[1]).toFixed(3)}, ${Number(coords[0]).toFixed(3)}`;
  }
  return 'Nearby location';
}

export function getEventDisplayMeta(item: any): { hostName: string; attendeeCount: number } {
  const hostObj = item?.organizer || item?.host || item?.createdBy;
  const hostName =
    (typeof hostObj === 'string' ? hostObj : hostObj?.displayName || hostObj?.name || hostObj?.username) ||
    'Community Host';
  const rawCount =
    item?.attendeeCount ??
    item?.attendeesCount ??
    (Array.isArray(item?.attendees) ? item.attendees.length : 0);
  const attendeeCount = typeof rawCount === 'number' && Number.isFinite(rawCount) && rawCount >= 0 ? rawCount : 0;
  return { hostName, attendeeCount };
}

export default function LocationEventsScreen() {
  const router = useRouter();
  const { showSuccess, showError } = useToast();

  const [events, setEvents] = useState<any[]>([]);
  const [category, setCategory] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const coordsRef = useRef<{ lat: number; lng: number }>({ lat: 28.6139, lng: 77.209 });

  const [selectedEvent, setSelectedEvent] = useState<any | null>(null);
  const [anonymousRsvp, setAnonymousRsvp] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [venue, setVenue] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadEvents = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      let lat = coordsRef.current.lat;
      let lng = coordsRef.current.lng;
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.status === 'granted') {
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          lat = pos.coords.latitude;
          lng = pos.coords.longitude;
          coordsRef.current = { lat, lng };
        }
      } catch {}

      const params: any = { lat, lng, radius: 50000 };
      if (category !== 'all') params.category = category;
      const res = await eventsApi.getNearby(params);
      const list = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : Array.isArray(res?.events) ? res.events : [];
      setEvents(list);
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Failed to load nearby events');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [category]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const handleRsvp = async (id: string, anonymous = false) => {
    try {
      await eventsApi.rsvp(id, anonymous);
      showSuccess(anonymous ? 'Anonymous RSVP confirmed' : 'RSVP confirmed');
      setSelectedEvent(null);
      loadEvents(true);
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Could not RSVP right now');
    }
  };

  const handleCreate = async () => {
    if (!title.trim()) {
      showError('Event title is required');
      return;
    }
    setSubmitting(true);
    try {
      const startIso = new Date(Date.now() + 3600 * 1000).toISOString();
      const endIso = new Date(Date.now() + 3 * 3600 * 1000).toISOString();
      await eventsApi.create({
        title: title.trim(),
        description: description.trim() || 'Live community event',
        category: category === 'all' ? 'social' : category,
        startDate: startIso,
        endDate: endIso,
        startTime: startIso,
        location: {
          type: 'Point',
          coordinates: [coordsRef.current.lng, coordsRef.current.lat],
          address: venue.trim() || 'Current Location',
        },
      });
      showSuccess('Event created');
      setShowCreate(false);
      setTitle('');
      setDescription('');
      setVenue('');
      loadEvents(true);
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Failed to create event');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={s.root}>
      <View style={s.header}>
        <View>
          <Text style={s.h1}>Live Events</Text>
          <Text style={s.sub}>Scheduled &amp; happening now near you</Text>
        </View>
        <View style={s.headerBtns}>
          <TouchableOpacity style={s.fullCreateBtn} onPress={() => router.push('/events/create' as any)}>
            <MaterialIcons name="edit-calendar" size={16} color={ASTRA_MAP.eventText} />
          </TouchableOpacity>
          <TouchableOpacity style={s.addBtn} onPress={() => setShowCreate(true)}>
            <MaterialIcons name="add" size={18} color="#09080f" />
            <Text style={s.addBtnText}>Host</Text>
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        horizontal
        data={CATEGORIES as unknown as string[]}
        keyExtractor={(c) => c}
        showsHorizontalScrollIndicator={false}
        style={{ maxHeight: 46 }}
        contentContainerStyle={s.chipsRow}
        renderItem={({ item }) => {
          const active = category === item;
          return (
            <TouchableOpacity
              onPress={() => setCategory(item)}
              style={[s.chip, active && s.chipActive]}
            >
              <Text style={[s.chipText, active && s.chipTextActive]}>
                {item.charAt(0).toUpperCase() + item.slice(1)}
              </Text>
            </TouchableOpacity>
          );
        }}
      />

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator color={ASTRA_MAP.event} />
          <Text style={s.muted}>Loading events...</Text>
        </View>
      ) : error ? (
        <View style={s.center}>
          <MaterialIcons name="error-outline" size={32} color={ASTRA_MAP.danger} />
          <Text style={s.errorText}>{error}</Text>
          <TouchableOpacity style={s.retryBtn} onPress={() => loadEvents(true)}>
            <Text style={s.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={events}
          keyExtractor={(item, i) => String(item._id || item.id || i)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadEvents(true)} tintColor={ASTRA_MAP.event} />}
          contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 40 }}
          ListEmptyComponent={
            <View style={s.center}>
              <MaterialIcons name="event-busy" size={36} color={ASTRA_MAP.textMuted} />
              <Text style={s.muted}>No events found in this category yet.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const eventId = String(item._id || item.id);
            const evLat = item.location?.coordinates?.[1] ?? item.latitude;
            const evLng = item.location?.coordinates?.[0] ?? item.longitude;
            const { hostName, attendeeCount } = getEventDisplayMeta(item);
            return (
              <TouchableOpacity
                style={s.card}
                activeOpacity={0.85}
                onPress={() => {
                  setAnonymousRsvp(false);
                  setSelectedEvent(item);
                }}
              >
                <View style={s.cardTop}>
                  <View style={s.liveBadge}>
                    <View style={s.liveDot} />
                    <Text style={s.liveText}>{(item.category || 'EVENT').toUpperCase()}</Text>
                  </View>
                  <Text style={s.timeText}>{formatEventTime(item)}</Text>
                </View>
                <Text style={s.cardTitle}>{item.title || item.name || 'Untitled Event'}</Text>
                {!!item.description && (
                  <Text style={s.cardDesc} numberOfLines={2}>{item.description}</Text>
                )}
                <View style={s.metaRow}>
                  <MaterialIcons name="place" size={14} color={ASTRA_MAP.event} />
                  <Text style={s.metaText} numberOfLines={1}>{formatEventVenue(item)}</Text>
                </View>
                <View style={s.metaSplitRow}>
                  <View style={s.metaInline}>
                    <MaterialIcons name="person-outline" size={14} color={ASTRA_MAP.textMuted} />
                    <Text style={s.metaSubText} numberOfLines={1}>{hostName}</Text>
                  </View>
                  <View style={s.metaInline}>
                    <MaterialIcons name="group" size={14} color={ASTRA_MAP.eventText} />
                    <Text style={s.metaSubText}>
                      {attendeeCount} going{item.maxAttendees ? ` / ${item.maxAttendees}` : ''}
                    </Text>
                  </View>
                </View>
                <View style={s.actions}>
                  <TouchableOpacity style={s.rsvpBtn} onPress={() => handleRsvp(eventId, false)}>
                    <MaterialIcons name="check-circle-outline" size={16} color="#09080f" />
                    <Text style={s.rsvpText}>{item.isRsvped ? 'Going' : 'RSVP'}</Text>
                  </TouchableOpacity>
                  {typeof evLat === 'number' && typeof evLng === 'number' && (
                    <TouchableOpacity
                      style={s.mapBtn}
                      onPress={() =>
                        router.push({
                          pathname: '/(tabs)/location',
                          params: { navLat: String(evLat), navLng: String(evLng), navName: item.title || 'Event' },
                        } as any)
                      }
                    >
                      <MaterialIcons name="map" size={16} color={ASTRA_MAP.textPrimary} />
                      <Text style={s.mapBtnText}>Show on Map</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {/* Event Detail Modal (Host, Attendee Count, Anonymous RSVP) */}
      <Modal visible={Boolean(selectedEvent)} transparent animationType="slide" onRequestClose={() => setSelectedEvent(null)}>
        <View style={s.modalBackdrop}>
          <View style={s.modalCard}>
            {selectedEvent && (() => {
              const evId = String(selectedEvent._id || selectedEvent.id);
              const { hostName, attendeeCount } = getEventDisplayMeta(selectedEvent);
              return (
                <ScrollView contentContainerStyle={{ gap: 10 }}>
                  <View style={s.cardTop}>
                    <View style={s.liveBadge}>
                      <View style={s.liveDot} />
                      <Text style={s.liveText}>{(selectedEvent.category || 'EVENT').toUpperCase()}</Text>
                    </View>
                    <TouchableOpacity onPress={() => setSelectedEvent(null)}>
                      <MaterialIcons name="close" size={22} color={ASTRA_MAP.textMuted} />
                    </TouchableOpacity>
                  </View>
                  <Text style={s.modalTitle}>{selectedEvent.title || 'Untitled Event'}</Text>
                  <Text style={s.timeText}>{formatEventTime(selectedEvent)}</Text>
                  <View style={s.metaRow}>
                    <MaterialIcons name="place" size={15} color={ASTRA_MAP.event} />
                    <Text style={s.metaText}>{formatEventVenue(selectedEvent)}</Text>
                  </View>
                  <View style={s.metaSplitRow}>
                    <Text style={s.metaSubText}>Hosted by {hostName}</Text>
                    <Text style={s.metaSubText}>{attendeeCount} attending</Text>
                  </View>
                  {!!selectedEvent.description && (
                    <Text style={s.cardDesc}>{selectedEvent.description}</Text>
                  )}
                  <View style={s.anonRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.anonTitle}>RSVP Anonymously</Text>
                      <Text style={s.metaSubText}>Hide your name from the public attendee list</Text>
                    </View>
                    <Switch
                      value={anonymousRsvp}
                      onValueChange={setAnonymousRsvp}
                      trackColor={{ false: ASTRA_MAP.borderStrong, true: ASTRA_MAP.event }}
                      thumbColor="#fff"
                    />
                  </View>
                  <View style={s.actions}>
                    <TouchableOpacity
                      style={s.mapBtn}
                      onPress={() => {
                        setSelectedEvent(null);
                        router.push(`/events/${evId}` as any);
                      }}
                    >
                      <Text style={s.mapBtnText}>Full Page</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={s.rsvpBtn} onPress={() => handleRsvp(evId, anonymousRsvp)}>
                      <MaterialIcons name="check-circle-outline" size={16} color="#09080f" />
                      <Text style={s.rsvpText}>{anonymousRsvp ? 'RSVP Anon' : 'Confirm RSVP'}</Text>
                    </TouchableOpacity>
                  </View>
                </ScrollView>
              );
            })()}
          </View>
        </View>
      </Modal>

      {/* Quick Host Event Modal */}
      <Modal visible={showCreate} transparent animationType="slide" onRequestClose={() => setShowCreate(false)}>
        <View style={s.modalBackdrop}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Host Live Event</Text>
            <TextInput
              style={s.input}
              placeholder="Event title *"
              placeholderTextColor={ASTRA_MAP.textMuted}
              value={title}
              onChangeText={setTitle}
            />
            <TextInput
              style={s.input}
              placeholder="Venue or street address"
              placeholderTextColor={ASTRA_MAP.textMuted}
              value={venue}
              onChangeText={setVenue}
            />
            <TextInput
              style={[s.input, { height: 76, textAlignVertical: 'top' }]}
              placeholder="Short description"
              placeholderTextColor={ASTRA_MAP.textMuted}
              multiline
              value={description}
              onChangeText={setDescription}
            />
            <View style={s.actions}>
              <TouchableOpacity style={s.mapBtn} onPress={() => setShowCreate(false)}>
                <Text style={s.mapBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.rsvpBtn} disabled={submitting} onPress={handleCreate}>
                <Text style={s.rsvpText}>{submitting ? 'Creating...' : 'Create Event'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: ASTRA_MAP.canvas },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  headerBtns: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fullCreateBtn: {
    width: 36,
    height: 36,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_MAP.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  h1: { color: ASTRA_MAP.textPrimary, fontSize: 20, fontWeight: '700' },
  sub: { color: ASTRA_MAP.textMuted, fontSize: 12, marginTop: 2 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: ASTRA_MAP.event,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: ASTRA_MAP.radiusCard,
  },
  addBtnText: { color: '#09080f', fontWeight: '700', fontSize: 13 },
  chipsRow: { paddingHorizontal: 14, gap: 8, alignItems: 'center' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: ASTRA_MAP.radiusPill,
    backgroundColor: ASTRA_MAP.surfaceSolid,
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
  },
  chipActive: { backgroundColor: ASTRA_MAP.eventBg, borderColor: ASTRA_MAP.event },
  chipText: { color: ASTRA_MAP.textSecondary, fontSize: 12, fontWeight: '600' },
  chipTextActive: { color: ASTRA_MAP.eventText },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  muted: { color: ASTRA_MAP.textMuted, fontSize: 13, textAlign: 'center' },
  errorText: { color: ASTRA_MAP.danger, fontSize: 13, textAlign: 'center' },
  retryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_MAP.borderStrong,
  },
  retryText: { color: ASTRA_MAP.textPrimary, fontWeight: '600', fontSize: 13 },
  card: {
    backgroundColor: ASTRA_MAP.surfaceSolid,
    borderRadius: ASTRA_MAP.radiusCard,
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
    padding: 14,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: ASTRA_MAP.radiusPill,
    backgroundColor: ASTRA_MAP.eventBg,
    borderWidth: 1,
    borderColor: ASTRA_MAP.event,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: ASTRA_MAP.active },
  liveText: { color: ASTRA_MAP.eventText, fontSize: 10.5, fontWeight: '700' },
  timeText: { color: ASTRA_MAP.textSecondary, fontSize: 12 },
  cardTitle: { color: ASTRA_MAP.textPrimary, fontSize: 16, fontWeight: '700' },
  cardDesc: { color: ASTRA_MAP.textSecondary, fontSize: 13, marginTop: 4, lineHeight: 18 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 10 },
  metaText: { color: ASTRA_MAP.textMuted, fontSize: 12, flex: 1 },
  metaSplitRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, gap: 10 },
  metaInline: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  metaSubText: { color: ASTRA_MAP.textMuted, fontSize: 11.5 },
  anonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
    marginTop: 4,
  },
  anonTitle: { color: ASTRA_MAP.textPrimary, fontSize: 13.5, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  rsvpBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.event,
  },
  rsvpText: { color: '#09080f', fontWeight: '700', fontSize: 13 },
  mapBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_MAP.borderStrong,
  },
  mapBtnText: { color: ASTRA_MAP.textPrimary, fontWeight: '600', fontSize: 13 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'center', padding: 18 },
  modalCard: {
    backgroundColor: ASTRA_MAP.surfaceSolid,
    borderRadius: ASTRA_MAP.radiusCard,
    borderWidth: 1,
    borderColor: ASTRA_MAP.borderStrong,
    padding: 18,
    gap: 10,
    maxHeight: '85%',
  },
  modalTitle: { color: ASTRA_MAP.textPrimary, fontSize: 17, fontWeight: '700', marginBottom: 4 },
  input: {
    backgroundColor: ASTRA_MAP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_MAP.borderStrong,
    borderRadius: ASTRA_MAP.radiusCard,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: ASTRA_MAP.textPrimary,
    fontSize: 14,
  },
});
