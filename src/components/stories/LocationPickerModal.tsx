import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, FlatList, TextInput, ActivityIndicator } from 'react-native';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { axiosClient } from '../../core/api/axiosClient';
import * as Location from 'expo-location';

interface LocationPickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (locationName: string) => void;
}

const DEFAULT_POPULAR_LOCATIONS = [
  { place_id: 'pop1', name: 'New York', display_name: 'New York, USA' },
  { place_id: 'pop2', name: 'London', display_name: 'London, United Kingdom' },
  { place_id: 'pop3', name: 'Tokyo', display_name: 'Tokyo, Japan' },
  { place_id: 'pop4', name: 'Mumbai', display_name: 'Mumbai, Maharashtra, India' },
  { place_id: 'pop5', name: 'Paris', display_name: 'Paris, France' },
  { place_id: 'pop6', name: 'San Francisco', display_name: 'San Francisco, CA, USA' },
  { place_id: 'pop7', name: 'Dubai', display_name: 'Dubai, United Arab Emirates' },
  { place_id: 'pop8', name: 'Sydney', display_name: 'Sydney, Australia' }
];

export default function LocationPickerModal({ visible, onClose, onSelect }: LocationPickerModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState<any[]>(DEFAULT_POPULAR_LOCATIONS);
  const [loading, setLoading] = useState(false);
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<any>(null);
  const [locationError, setLocationError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setSearchQuery('');
      setLocationError(null);
      setResults(DEFAULT_POPULAR_LOCATIONS);
      autoDetectLocation();
    }
  }, [visible]);

  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      if (searchQuery.trim().length > 2) {
        handleSearch();
      } else if (!searchQuery.trim()) {
        const base = currentLocation ? [currentLocation, ...DEFAULT_POPULAR_LOCATIONS] : DEFAULT_POPULAR_LOCATIONS;
        setResults(base);
      }
    }, 400);
    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery, currentLocation]);

  const autoDetectLocation = async () => {
    setDetectingLocation(true);
    setLocationError(null);
    try {
      // 1. Check & Request Location Permission
      let { status } = await Location.getForegroundPermissionsAsync();
      if (status !== 'granted') {
        const res = await Location.requestForegroundPermissionsAsync();
        status = res.status;
      }

      if (status !== 'granted') {
        setLocationError('Permission denied. Tap to allow location access.');
        setDetectingLocation(false);
        return;
      }

      // 2. Try fast last known position first, fallback to getCurrentPosition
      let loc = await Location.getLastKnownPositionAsync({});
      if (!loc) {
        loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced
        });
      }

      if (loc?.coords) {
        const { latitude, longitude } = loc.coords;
        let placeName = '';
        let fullAddress = '';

        // Try native reverse geocoding
        try {
          const geocode = await Location.reverseGeocodeAsync({ latitude, longitude });
          if (geocode && geocode.length > 0) {
            const p = geocode[0];
            placeName = p.city || p.district || p.region || p.name || 'Current Location';
            fullAddress = `${p.name ? p.name + ', ' : ''}${p.city ? p.city + ', ' : ''}${p.country || ''}`.replace(/(^, )|(, $)/g, '');
          }
        } catch (geoErr) {
          // Fallback reverse geocode via Nominatim
          const nomRes = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`, {
            headers: { 'User-Agent': 'WebSocketMobileApp/1.0' }
          });
          const nomData = await nomRes.json();
          if (nomData?.display_name) {
            placeName = nomData.address?.city || nomData.address?.town || nomData.address?.village || nomData.name || 'Current Location';
            fullAddress = nomData.display_name;
          }
        }

        const currentObj = {
          place_id: 'current',
          name: placeName || 'Current Location',
          display_name: fullAddress || `Lat: ${latitude.toFixed(2)}, Lon: ${longitude.toFixed(2)}`
        };

        setCurrentLocation(currentObj);
        setResults([currentObj, ...DEFAULT_POPULAR_LOCATIONS]);
      } else {
        setLocationError('Could not determine position. Select a suggested location below.');
      }
    } catch (err: any) {
      console.warn('Location detection warning:', err);
      setLocationError('Tap to enable location or pick a suggested city.');
    } finally {
      setDetectingLocation(false);
    }
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) {
      const base = currentLocation ? [currentLocation, ...DEFAULT_POPULAR_LOCATIONS] : DEFAULT_POPULAR_LOCATIONS;
      setResults(base);
      return;
    }
    setLoading(true);
    try {
      // 1. Attempt backend API search
      const response = await axiosClient.get(`/location/search?q=${encodeURIComponent(searchQuery)}`);
      if (response.data.success && Array.isArray(response.data.data) && response.data.data.length > 0) {
        setResults(response.data.data);
        setLoading(false);
        return;
      }
    } catch (e) {
      console.warn('Backend location search failed, using Nominatim fallback:', e);
    }

    // 2. OpenStreetMap Nominatim search fallback (works 100% client-side)
    try {
      const nomRes = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchQuery)}&limit=10`, {
        headers: { 'User-Agent': 'WebSocketMobileApp/1.0' }
      });
      const nomData = await nomRes.json();
      if (Array.isArray(nomData)) {
        const formatted = nomData.map((item: any) => ({
          place_id: item.place_id,
          name: item.name || item.display_name.split(',')[0],
          display_name: item.display_name
        }));
        setResults(formatted);
      }
    } catch (fallbackErr) {
      console.error('Nominatim fallback error:', fallbackErr);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.modalBg}>
        <View style={styles.modalContent}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.title}>Location Tag</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={28} color="#fff" />
            </TouchableOpacity>
          </View>

          {/* Search Box */}
          <View style={styles.searchContainer}>
            <Ionicons name="search" size={20} color="#888" style={{ marginRight: 10 }} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search location (city, place, country)..."
              placeholderTextColor="#888"
              value={searchQuery}
              onChangeText={setSearchQuery}
              returnKeyType="search"
            />
            {searchQuery !== '' && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={18} color="#888" />
              </TouchableOpacity>
            )}
          </View>

          {/* Current Location Trigger Bar */}
          <TouchableOpacity
            style={styles.detectLocationBar}
            onPress={autoDetectLocation}
            disabled={detectingLocation}
          >
            <View style={styles.detectIconWrap}>
              {detectingLocation ? (
                <ActivityIndicator size="small" color="#10b981" />
              ) : (
                <MaterialIcons name="my-location" size={22} color="#10b981" />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.detectTitle}>
                {detectingLocation
                  ? 'Detecting current location...'
                  : currentLocation
                  ? `📍 ${currentLocation.name}`
                  : 'Use Current Location'}
              </Text>
              <Text style={styles.detectSub}>
                {currentLocation
                  ? currentLocation.display_name
                  : locationError || 'Tap to request GPS access & detect city'}
              </Text>
            </View>
            {currentLocation && (
              <TouchableOpacity
                onPress={() => onSelect(currentLocation.name || currentLocation.display_name)}
                style={styles.selectBadgeBtn}
              >
                <Text style={styles.selectBadgeText}>Select</Text>
              </TouchableOpacity>
            )}
          </TouchableOpacity>

          {/* Section Divider */}
          <View style={styles.suggestionsHeader}>
            <Text style={styles.suggestionsTitle}>
              {searchQuery.trim() ? 'Search Results' : 'Suggested Locations'}
            </Text>
          </View>

          {/* Results List */}
          {loading ? (
            <ActivityIndicator size="large" color="#3b82f6" style={{ marginTop: 40 }} />
          ) : (
            <FlatList
              data={results}
              keyExtractor={(item, index) => item.place_id ? item.place_id.toString() : index.toString()}
              renderItem={({ item }) => {
                const isCurrent = item.place_id === 'current';
                return (
                  <TouchableOpacity 
                    style={styles.item}
                    onPress={() => onSelect(item.name || item.display_name)}
                  >
                    <MaterialIcons 
                      name={isCurrent ? 'my-location' : 'location-on'} 
                      size={24} 
                      color={isCurrent ? '#10b981' : '#3b82f6'} 
                      style={{ marginRight: 14 }} 
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.itemName, isCurrent && { color: '#10b981' }]} numberOfLines={1}>
                        {isCurrent ? `Current Location (${item.name})` : item.name}
                      </Text>
                      <Text style={styles.itemAddress} numberOfLines={1}>{item.display_name}</Text>
                    </View>
                    <MaterialIcons name="chevron-right" size={20} color="#64748b" />
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#1e293b',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    height: '82%',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)'
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  title: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0f172a',
    marginHorizontal: 16,
    marginTop: 14,
    marginBottom: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    height: 46,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)'
  },
  searchInput: {
    flex: 1,
    color: '#fff',
    fontSize: 14
  },
  detectLocationBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderColor: 'rgba(16, 185, 129, 0.3)',
    borderWidth: 1,
    borderRadius: 14,
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 12,
    gap: 12
  },
  detectIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  detectTitle: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 13
  },
  detectSub: {
    color: '#94a3b8',
    fontSize: 11,
    marginTop: 2
  },
  selectBadgeBtn: {
    backgroundColor: '#10b981',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8
  },
  selectBadgeText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 12
  },
  suggestionsHeader: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)'
  },
  suggestionsTitle: {
    color: '#38bdf8',
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 0.5
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  itemName: {
    color: '#fff',
    fontSize: 15,
    fontWeight: 'bold',
  },
  itemAddress: {
    color: '#94a3b8',
    fontSize: 12,
    marginTop: 2,
  },
});
