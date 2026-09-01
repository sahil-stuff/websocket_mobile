import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, FlatList, TextInput, ActivityIndicator } from 'react-native';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';
import * as Location from 'expo-location';

interface LocationPickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (locationName: string) => void;
}

export default function LocationPickerModal({ visible, onClose, onSelect }: LocationPickerModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<any>(null);

  useEffect(() => {
    if (visible) {
      fetchCurrentLocation();
    }
  }, [visible]);

  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      if (searchQuery.trim().length > 2) {
        handleSearch();
      } else if (!searchQuery.trim()) {
        setResults(currentLocation ? [currentLocation] : []);
      }
    }, 500);
    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery, currentLocation]);

  const fetchCurrentLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      
      const location = await Location.getCurrentPositionAsync({});
      // Reverse geocode to get city/neighborhood name
      const geocode = await Location.reverseGeocodeAsync({
        latitude: location.coords.latitude,
        longitude: location.coords.longitude
      });
      
      if (geocode.length > 0) {
        const place = geocode[0];
        const name = place.city || place.region || place.country || 'Current Location';
        const display_name = `${place.name ? place.name + ', ' : ''}${place.city ? place.city + ', ' : ''}${place.country || ''}`;
        
        const currentLocObj = {
          place_id: 'current',
          name,
          display_name: display_name.replace(/(^, )|(, $)/g, '') || name
        };
        setCurrentLocation(currentLocObj);
        setResults([currentLocObj]);
      }
    } catch (e) {
      console.warn('Failed to fetch current location:', e);
    }
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) {
      setResults(currentLocation ? [currentLocation] : []);
      return;
    }
    setLoading(true);
    try {
      // The webapp calls /api/location/search?q=...
      const response = await axiosClient.get(`/location/search?q=${encodeURIComponent(searchQuery)}`);
      if (response.data.success) {
        setResults(response.data.data || []);
      }
    } catch (e) {
      console.error('Location search failed', e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.modalBg}>
        <View style={styles.modalContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Location</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={28} color="#fff" />
            </TouchableOpacity>
          </View>

          <View style={styles.searchContainer}>
            <Ionicons name="search" size={20} color="#888" style={{ marginRight: 10 }} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search location..."
              placeholderTextColor="#888"
              value={searchQuery}
              onChangeText={setSearchQuery}
              returnKeyType="search"
            />
          </View>

          {loading ? (
            <ActivityIndicator size="large" color="#0d59f2" style={{ marginTop: 50 }} />
          ) : (
            <FlatList
              data={results}
              keyExtractor={(item, index) => item.place_id ? item.place_id.toString() : index.toString()}
              renderItem={({ item }) => (
                <TouchableOpacity 
                  style={styles.item}
                  onPress={() => onSelect(item.name || item.display_name)}
                >
                  <MaterialIcons 
                    name={item.place_id === 'current' ? 'my-location' : 'location-on'} 
                    size={24} 
                    color={item.place_id === 'current' ? '#10b981' : '#0d59f2'} 
                    style={{ marginRight: 15 }} 
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemName, item.place_id === 'current' && { color: '#10b981' }]} numberOfLines={1}>
                      {item.place_id === 'current' ? 'Current Location' : (item.name || item.display_name.split(',')[0])}
                    </Text>
                    <Text style={styles.itemAddress} numberOfLines={1}>{item.display_name}</Text>
                  </View>
                </TouchableOpacity>
              )}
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
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#1e293b',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    height: '80%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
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
    margin: 20,
    paddingHorizontal: 15,
    borderRadius: 10,
    height: 40,
  },
  searchInput: {
    flex: 1,
    color: '#fff',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  itemName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  itemAddress: {
    color: '#aaa',
    fontSize: 14,
    marginTop: 4,
  },
});
