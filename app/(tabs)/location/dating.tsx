import React from 'react';
import { View, Text } from 'react-native';

export default function DatingSubServiceScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: '#090d16', padding: 16 }}>
      <View style={{ marginBottom: 12 }}>
        <Text style={{ fontSize: 18, fontWeight: 'bold', color: '#ffffff' }}>
          ❤️ Dating (Location Sub-Service)
        </Text>
        <Text style={{ color: '#94a3b8', fontSize: 12, marginTop: 2 }}>
          Discover profiles near your location
        </Text>
      </View>
    </View>
  );
}
