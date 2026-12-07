import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  FlatList,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';

interface LocationHistoryItem {
  id: string;
  locationName: string;
  category: string;
  timestamp: string;
  duration: string;
  coordinates: { latitude: number; longitude: number };
}

export default function LocationHistoryScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [timeFilter, setTimeFilter] = useState<'today' | 'week' | 'month'>('week');
  const [historyItems, setHistoryItems] = useState<LocationHistoryItem[]>([]);
  const [stats, setStats] = useState({
    totalPlaces: 14,
    totalDistanceKm: '42.5',
    mostVisited: 'Downtown Tech Hub',
    ghostModeHours: '18h',
  });

  useEffect(() => {
    fetchHistory();
  }, [timeFilter]);

  const fetchHistory = async () => {
    try {
      setLoading(true);
      const res = await axiosClient.get(ENDPOINTS.LOCATION.HISTORY, {
        params: { range: timeFilter },
      });
      if (res.data?.success && res.data?.data) {
        setHistoryItems(res.data.data);
      } else {
        // Mock fallback data for demonstration
        setHistoryItems([
          {
            id: '1',
            locationName: 'Central Park Lounge',
            category: 'Social Spot',
            timestamp: 'Today, 2:15 PM',
            duration: '1h 45m',
            coordinates: { latitude: 37.7749, longitude: -122.4194 },
          },
          {
            id: '2',
            locationName: 'Innovation Hub & Coworking',
            category: 'Workplace',
            timestamp: 'Yesterday, 10:00 AM',
            duration: '6h 30m',
            coordinates: { latitude: 37.7833, longitude: -122.4167 },
          },
          {
            id: '3',
            locationName: 'Blue Bottle Cafe',
            category: 'Dining',
            timestamp: 'Oct 14, 4:30 PM',
            duration: '45m',
            coordinates: { latitude: 37.7695, longitude: -122.4469 },
          },
          {
            id: '4',
            locationName: 'Skyline Viewpoint',
            category: 'Recreation',
            timestamp: 'Oct 12, 6:00 PM',
            duration: '2h 10m',
            coordinates: { latitude: 37.8083, longitude: -122.4156 },
          },
        ]);
      }
    } catch (err) {
      console.warn('Failed to fetch location history:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleClearHistory = () => {
    Alert.alert(
      'Clear Location History',
      'Are you sure you want to permanently erase your movement timeline?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: async () => {
            try {
              await axiosClient.delete(ENDPOINTS.LOCATION.HISTORY);
              setHistoryItems([]);
              Alert.alert('Cleared', 'Your location history has been erased.');
            } catch {
              setHistoryItems([]);
            }
          },
        },
      ]
    );
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#090d16' }} contentContainerStyle={{ padding: 16 }}>
      {/* Header Title */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <View>
          <Text style={{ fontSize: 22, fontWeight: 'bold', color: '#ffffff' }}>📜 Location History</Text>
          <Text style={{ fontSize: 13, color: '#94a3b8', marginTop: 2 }}>
            Analytics & Timeline of Places Visited
          </Text>
        </View>

        <TouchableOpacity
          onPress={handleClearHistory}
          style={{
            paddingVertical: 6,
            paddingHorizontal: 12,
            backgroundColor: 'rgba(239, 68, 68, 0.15)',
            borderColor: 'rgba(239, 68, 68, 0.4)',
            borderWidth: 1,
            borderRadius: 8,
          }}
        >
          <Text style={{ color: '#f87171', fontSize: 12, fontWeight: 'bold' }}>Clear Log</Text>
        </TouchableOpacity>
      </View>

      {/* Analytics Metric Cards */}
      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 20 }}>
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(15, 23, 42, 0.8)',
            borderColor: 'rgba(255, 255, 255, 0.1)',
            borderWidth: 1,
            borderRadius: 14,
            padding: 14,
          }}
        >
          <Text style={{ fontSize: 20, fontWeight: 'bold', color: '#38bdf8' }}>{stats.totalPlaces}</Text>
          <Text style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>Places Visited</Text>
        </View>

        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(15, 23, 42, 0.8)',
            borderColor: 'rgba(255, 255, 255, 0.1)',
            borderWidth: 1,
            borderRadius: 14,
            padding: 14,
          }}
        >
          <Text style={{ fontSize: 20, fontWeight: 'bold', color: '#a855f7' }}>{stats.totalDistanceKm} km</Text>
          <Text style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>Distance Covered</Text>
        </View>

        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(15, 23, 42, 0.8)',
            borderColor: 'rgba(255, 255, 255, 0.1)',
            borderWidth: 1,
            borderRadius: 14,
            padding: 14,
          }}
        >
          <Text style={{ fontSize: 20, fontWeight: 'bold', color: '#10b981' }}>{stats.ghostModeHours}</Text>
          <Text style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>Ghost Mode</Text>
        </View>
      </View>

      {/* Time Filter Segment Controls */}
      <View
        style={{
          flexDirection: 'row',
          backgroundColor: 'rgba(15, 23, 42, 0.9)',
          borderRadius: 12,
          padding: 4,
          marginBottom: 16,
          borderWidth: 1,
          borderColor: 'rgba(255, 255, 255, 0.08)',
        }}
      >
        {(['today', 'week', 'month'] as const).map((filter) => (
          <TouchableOpacity
            key={filter}
            onPress={() => setTimeFilter(filter)}
            style={{
              flex: 1,
              paddingVertical: 8,
              borderRadius: 8,
              alignItems: 'center',
              backgroundColor: timeFilter === filter ? '#0d59f2' : 'transparent',
            }}
          >
            <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: 'bold', textTransform: 'capitalize' }}>
              {filter === 'today' ? 'Today' : filter === 'week' ? 'Past 7 Days' : 'Past 30 Days'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Timeline List */}
      {loading ? (
        <View style={{ padding: 40, alignItems: 'center' }}>
          <ActivityIndicator size="large" color="#0d59f2" />
        </View>
      ) : historyItems.length === 0 ? (
        <View
          style={{
            padding: 30,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            borderRadius: 16,
            alignItems: 'center',
            borderWidth: 1,
            borderColor: 'rgba(255, 255, 255, 0.08)',
          }}
        >
          <Ionicons name="location-outline" size={40} color="#64748b" />
          <Text style={{ color: '#ffffff', fontSize: 15, fontWeight: 'bold', marginTop: 8 }}>
            No History Recorded
          </Text>
          <Text style={{ color: '#94a3b8', fontSize: 12, textAlign: 'center', marginTop: 4 }}>
            Enable location tracking or turn off Ghost Mode to log place visits.
          </Text>
        </View>
      ) : (
        historyItems.map((item, index) => (
          <View
            key={item.id}
            style={{
              flexDirection: 'row',
              marginBottom: 14,
              backgroundColor: 'rgba(15, 23, 42, 0.8)',
              borderColor: 'rgba(255, 255, 255, 0.08)',
              borderWidth: 1,
              borderRadius: 14,
              padding: 14,
              alignItems: 'center',
            }}
          >
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: 'rgba(13, 89, 242, 0.2)',
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: 12,
              }}
            >
              <Ionicons name="location" size={22} color="#38bdf8" />
            </View>

            <View style={{ flex: 1 }}>
              <Text style={{ color: '#ffffff', fontSize: 15, fontWeight: 'bold' }}>{item.locationName}</Text>
              <Text style={{ color: '#94a3b8', fontSize: 12, marginTop: 2 }}>
                {item.category} • Dwell: {item.duration}
              </Text>
              <Text style={{ color: '#64748b', fontSize: 11, marginTop: 2 }}>{item.timestamp}</Text>
            </View>

            <TouchableOpacity
              onPress={() => router.push(`/(tabs)/location?lat=${item.coordinates.latitude}&lng=${item.coordinates.longitude}`)}
              style={{
                padding: 8,
                backgroundColor: 'rgba(255, 255, 255, 0.06)',
                borderRadius: 8,
              }}
            >
              <Ionicons name="navigate-outline" size={18} color="#ffffff" />
            </TouchableOpacity>
          </View>
        ))
      )}
    </ScrollView>
  );
}
