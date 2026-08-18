import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, FlatList, Switch, ActivityIndicator, Alert } from 'react-native';
import { axiosClient } from '../../../src/core/api/axiosClient';

export default function EventsSubServiceScreen() {
  const [anonymousRsvp, setAnonymousRsvp] = useState(false);
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchEvents();
  }, []);

  const fetchEvents = async () => {
    try {
      setLoading(true);
      const res = await axiosClient.get('/location/nearby-events?radius=10');
      setEvents(res.data.data || res.data || []);
    } catch (error) {
      console.error('Failed to fetch events:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleRsvp = async (eventId: string) => {
    try {
      await axiosClient.post(`/events/${eventId}/rsvp`, { anonymous: anonymousRsvp });
      Alert.alert('Success', 'You have RSVPed to the event!');
      fetchEvents(); // Refresh attendee count
    } catch (error) {
      console.error('Failed to RSVP:', error);
      Alert.alert('Error', 'Failed to RSVP');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#090d16', padding: 16 }}>
      <View style={{ marginBottom: 12 }}>
        <Text style={{ fontSize: 18, fontWeight: 'bold', color: '#ffffff' }}>
          🎉 Nearby Events (Location Sub-Service)
        </Text>
        <Text style={{ color: '#94a3b8', fontSize: 12, marginTop: 2 }}>
          Discover events pinned around your location
        </Text>
      </View>

      {/* RSVP Privacy Option Toggle */}
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: 12,
          borderRadius: 14,
          backgroundColor: 'rgba(255, 255, 255, 0.06)',
          borderWidth: 1,
          borderColor: 'rgba(255, 255, 255, 0.1)',
          marginBottom: 16,
        }}
      >
        <View>
          <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: 'bold' }}>Anonymous RSVP</Text>
          <Text style={{ color: '#94a3b8', fontSize: 11 }}>Hide name in attendee list</Text>
        </View>
        <Switch
          value={anonymousRsvp}
          onValueChange={setAnonymousRsvp}
          trackColor={{ false: '#334155', true: '#0d59f2' }}
        />
      </View>

      {loading ? (
        <ActivityIndicator color="#0d59f2" />
      ) : (
        <FlatList
          data={events}
          keyExtractor={(item) => item._id || Math.random().toString()}
          ListEmptyComponent={<Text style={{ color: '#94a3b8', textAlign: 'center' }}>No events nearby</Text>}
          renderItem={({ item }) => (
            <View
              style={{
                padding: 16,
                borderRadius: 16,
                backgroundColor: 'rgba(255, 255, 255, 0.06)',
                borderWidth: 1,
                borderColor: 'rgba(255, 255, 255, 0.1)',
                marginBottom: 12,
                gap: 8,
              }}
            >
              <Text style={{ color: '#ffffff', fontSize: 16, fontWeight: 'bold' }}>{item.title}</Text>
              <Text style={{ color: '#60a5fa', fontSize: 12 }}>📍 {item.location?.type || 'Nearby'} • {item.attendees?.length || 0} Attending</Text>

              <TouchableOpacity
                onPress={() => handleRsvp(item._id)}
                style={{
                  backgroundColor: '#0d59f2',
                  paddingVertical: 10,
                  borderRadius: 10,
                  alignItems: 'center',
                  marginTop: 4,
                }}
              >
                <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: 'bold' }}>
                  RSVP {anonymousRsvp ? '(Anonymous)' : '(Public)'}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        />
      )}
    </View>
  );
}
