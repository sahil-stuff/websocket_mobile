import React, { useEffect } from 'react';
import { View, Text, TouchableOpacity, FlatList, ActivityIndicator } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../../src/store';
import { fetchGeofences } from '../../../src/features/location/locationSlice';

export default function GeofenceManagerScreen() {
  const dispatch = useDispatch<any>();
  const { activeGeofences, isLoading } = useSelector((state: RootState) => state.location);

  useEffect(() => {
    dispatch(fetchGeofences());
  }, [dispatch]);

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

      {isLoading ? (
        <ActivityIndicator color="#0d59f2" />
      ) : (
        <FlatList
          data={activeGeofences}
          keyExtractor={(item: any) => item.id || Math.random().toString()}
          renderItem={({ item }: { item: any }) => (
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
            </View>
          )}
        />
      )}
    </View>
  );
}
