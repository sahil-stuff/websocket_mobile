import React from 'react';
import { View, Text, TouchableOpacity, FlatList } from 'react-native';

const MOCK_GEOFENCES = [
  { id: '1', name: 'Downtown Hub Zone', radius: '300m', status: 'ACTIVE' },
  { id: '2', name: 'Office Workstation Boundary', radius: '150m', status: 'ACTIVE' },
];

export default function GeofenceManagerScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: '#090d16', padding: 16 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <View>
          <Text style={{ fontSize: 18, fontWeight: 'bold', color: '#ffffff' }}>
            🏢 Active Geofence Zones
          </Text>
          <Text style={{ color: '#94a3b8', fontSize: 12, marginTop: 2 }}>
            Background boundary alerts & triggers
          </Text>
        </View>
        <TouchableOpacity
          style={{
            backgroundColor: '#0d59f2',
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 10,
          }}
        >
          <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: 'bold' }}>+ New Zone</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={MOCK_GEOFENCES}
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
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <View>
              <Text style={{ color: '#ffffff', fontSize: 15, fontWeight: 'bold' }}>{item.name}</Text>
              <Text style={{ color: '#94a3b8', fontSize: 12, marginTop: 2 }}>Radius: {item.radius}</Text>
            </View>

            <View style={{ backgroundColor: 'rgba(34, 197, 94, 0.2)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}>
              <Text style={{ color: '#4ade80', fontSize: 10, fontWeight: 'bold' }}>{item.status}</Text>
            </View>
          </View>
        )}
      />
    </View>
  );
}
