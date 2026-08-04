import React, { useState } from 'react';
import { View, Text, TouchableOpacity, FlatList, Switch } from 'react-native';

const MOCK_EVENTS = [
  { id: '1', title: 'Tech Founders Mixer 2026', distance: '1.2 km away', attendees: 24 },
  { id: '2', title: 'Downtown AI Workshop', distance: '2.8 km away', attendees: 15 },
];

export default function EventsSubServiceScreen() {
  const [anonymousRsvp, setAnonymousRsvp] = useState(false);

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

      <FlatList
        data={MOCK_EVENTS}
        keyExtractor={(item) => item.id}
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
            <Text style={{ color: '#60a5fa', fontSize: 12 }}>📍 {item.distance} • {item.attendees} Attending</Text>

            <TouchableOpacity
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
    </View>
  );
}
