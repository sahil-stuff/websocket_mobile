import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, TextInput,
  StyleSheet, SafeAreaView, Dimensions, ActivityIndicator, Alert, Keyboard
} from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';
import { socketClient } from '../../../src/core/socket/socketClient';
import { LeafletMapView } from '../../../src/components/map/LeafletMapView';
import * as Location from 'expo-location';

const { width } = Dimensions.get('window');

const LAYER_FILTERS = [
  { label: 'All', icon: 'layers', color: '#ffffff', activeBg: '#1d4ed8' },
  { label: 'Users', icon: 'group', color: '#3b82f6', activeBg: 'transparent' },
  { label: 'Events', icon: 'event', color: '#22c55e', activeBg: 'transparent' },
  { label: 'Dating', icon: 'favorite', color: '#ec4899', activeBg: 'transparent' },
  { label: 'Business', icon: 'storefront', color: '#f59e0b', activeBg: 'transparent' },
];

export default function LocationHubScreen() {
  const router = useRouter();
  const [activeLayer, setActiveLayer] = useState('All');
  const [markers, setMarkers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedCard, setSelectedCard] = useState<any>(null);
  
  // New State for Agent 5 Features
  const [currentLocation, setCurrentLocation] = useState<{latitude: number, longitude: number} | null>(null);
  const [routeCoords, setRouteCoords] = useState<[number, number][]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [discoveryResults, setDiscoveryResults] = useState<any[]>([]);

  // Default region (fallback)
  const [region, setRegion] = useState({
    latitude: 37.7749,
    longitude: -122.4194,
    latitudeDelta: 0.0922,
    longitudeDelta: 0.0421,
  });

  const fetchMapData = async () => {
    try {
      setLoading(true);
      const layerParam = activeLayer === 'All' ? 'all' : activeLayer.toLowerCase();
      const res = await axiosClient.get(`${ENDPOINTS.LOCATION.NEARBY}?lng=${region.longitude}&lat=${region.latitude}&radius=10&layers=${layerParam}`);
      
      const data = res.data.data || res.data || [];
      if (Array.isArray(data)) {
        const apiMarkers = data.map((item: any, i: number) => ({
          id: item._id || item.id || i.toString(),
          latitude: item.location?.coordinates?.[1] || item.lat || (region.latitude + (Math.random() * 0.02 - 0.01)),
          longitude: item.location?.coordinates?.[0] || item.lng || (region.longitude + (Math.random() * 0.02 - 0.01)),
          title: item.name || item.username || item.title || 'Unknown',
          subtitle: item.description || item.bio || 'Tap to view details',
          type: item.type || item.layer || 'user',
          status: item.status || 'offline',
          avatar: item.avatar || null,
        }));
        setMarkers(apiMarkers);
      }
    } catch (err) {
      console.error('Error fetching map data', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMapData();
  }, [activeLayer]);

  useEffect(() => {
    let locationSubscription: Location.LocationSubscription | null = null;

    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        console.warn('Permission to access location was denied');
        return;
      }

      try {
        // Force an immediate fetch. Emulators often fail getCurrentPositionAsync, so we use getLastKnownPositionAsync as fallback
        let initialLocation = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
        
        if (!initialLocation) {
          initialLocation = await Location.getLastKnownPositionAsync();
        }

        if (initialLocation) {
          const initialCoords = { latitude: initialLocation.coords.latitude, longitude: initialLocation.coords.longitude };
          setCurrentLocation(initialCoords);
          setRegion(r => ({ ...r, ...initialCoords }));
        }

        // Now set up the watcher for future movements
        locationSubscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Balanced,
            timeInterval: 10000,
            distanceInterval: 10,
          },
          async (location) => {
            const coords = { latitude: location.coords.latitude, longitude: location.coords.longitude };
            
            // We use functional state update to avoid stale closures
            setCurrentLocation((prev) => {
              if (!prev) {
                setRegion(r => ({ ...r, ...coords }));
              }
              return coords;
            });

            const payload = {
              location: { lat: coords.latitude, lng: coords.longitude },
              accuracy: location.coords.accuracy,
              timestamp: new Date().toISOString()
            };
            
            socketClient.getSocket()?.emit('location:update', payload);
            
            await axiosClient.post(ENDPOINTS.LOCATION.UPDATE, {
              coordinates: coords,
              accuracy: location.coords.accuracy
            }).catch(() => {});
          }
        );
      } catch (error) {
        console.log('[Location Watch Error]', error);
        // Alert.alert('GPS Error', 'Unable to start location tracking.');
      }
    })();

    return () => {
      if (locationSubscription) {
        locationSubscription.remove();
      }
    };
  }, []);

  // Socket Listeners for Discovery & Live Users
  useEffect(() => {
    const socket = socketClient.getSocket();
    if (!socket) return;

    const handleUserLocationUpdate = (data: any) => {
      setMarkers(prev => {
        const existing = prev.find(m => m.id === data.userId);
        if (existing) {
          return prev.map(m => m.id === data.userId ? { ...m, latitude: data.latitude, longitude: data.longitude } : m);
        }
        return prev;
      });
    };

    const handleDiscoveryResults = (data: any) => {
      setLoading(false);
      setDiscoveryResults(data.users || data.events || data.voiceRooms || []);
      if (data.users?.length > 0) {
        Alert.alert('Discovery', `Found ${data.users.length} users nearby!`);
      } else {
        Alert.alert('Discovery', 'No new entities found nearby.');
      }
    };

    socket.on('user:location-update', handleUserLocationUpdate);
    socket.on('discovery:results', handleDiscoveryResults);

    return () => {
      socket.off('user:location-update', handleUserLocationUpdate);
      socket.off('discovery:results', handleDiscoveryResults);
    };
  }, []);

  const handleCenterLocation = () => {
    if (currentLocation) {
      setRegion({
        ...region,
        latitude: currentLocation.latitude,
        longitude: currentLocation.longitude,
      });
    } else {
      Alert.alert('GPS Unavailable', 'Could not detect location. Make sure it is enabled.');
    }
  };

  const handleSearch = async () => {
    Keyboard.dismiss();
    if (!searchQuery.trim()) return;
    try {
      setLoading(true);
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchQuery)}`, {
        headers: {
          'User-Agent': 'WebSocketMobileApp/1.0',
          'Accept-Language': 'en-US,en;q=0.9'
        }
      });
      
      if (!res.ok) throw new Error('Geocoding API error');
      
      const places = await res.json();
      
      if (places && places.length > 0) {
        const place = places[0];
        setRegion({
          ...region,
          latitude: parseFloat(place.lat),
          longitude: parseFloat(place.lon),
        });
      } else {
        Alert.alert('Search', 'No places found matching that query.');
      }
    } catch (err) {
      console.log('Search Error', err);
      Alert.alert('Search Error', 'Could not connect to search service.');
    } finally {
      setLoading(false);
    }
  };

  const handleLongPress = async (coord: { latitude: number; longitude: number }) => {
    if (!currentLocation) {
      Alert.alert('Location Required', 'Your current location is unknown.');
      return;
    }
    try {
      setLoading(true);
      // Constructing GET request per map routes
      const res = await axiosClient.get(`${ENDPOINTS.MAP.ROUTE}?from=${currentLocation.latitude},${currentLocation.longitude}&to=${coord.latitude},${coord.longitude}&profile=driving`);
      
      const coords = res.data.coordinates || res.data.route || [];
      if (coords.length > 0) {
         // OSRM usually returns [lng, lat], Leaflet wants [lat, lng]
         const mapped = coords.map((c: any) => Array.isArray(c) ? [c[1], c[0]] : [c.lat, c.lng]);
         setRouteCoords(mapped);
      } else {
        Alert.alert('Routing', 'Could not find a route.');
      }
    } catch (e) {
      Alert.alert('Routing Error', 'Failed to fetch route.');
    } finally {
      setLoading(false);
    }
  };

  const triggerDiscovery = () => {
    if (!currentLocation) return;
    setLoading(true);
    socketClient.getSocket()?.emit('discovery:nearby', { 
      lat: currentLocation.latitude, 
      lng: currentLocation.longitude, 
      radius: 5000 
    });
  };

  const getMarkerColor = (type: string) => {
    switch (type) {
      case 'event': return '#22c55e';
      case 'dating': return '#ec4899';
      case 'business': return '#f59e0b';
      case 'user': 
      default: return '#3b82f6';
    }
  };

  return (
    <View style={s.root}>
      <LeafletMapView
        region={region}
        currentLocation={currentLocation}
        routeCoords={routeCoords}
        markers={markers}
        onMarkerPress={(marker) => setSelectedCard(marker)}
        onLongPress={handleLongPress}
      />

      <SafeAreaView style={s.topOverlay}>
        {/* Search Bar */}
        <View style={s.searchContainer}>
          <MaterialIcons name="search" size={20} color="#94a3b8" />
          <TextInput 
            style={s.searchInput}
            placeholder="Search places..."
            placeholderTextColor="#64748b"
            value={searchQuery}
            onChangeText={setSearchQuery}
            onSubmitEditing={handleSearch}
          />
        </View>

        {/* Layer Filter Chips */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.layerRow}>
          {LAYER_FILTERS.map((f) => (
            <TouchableOpacity
              key={f.label}
              onPress={() => setActiveLayer(f.label)}
              style={[s.layerChip, activeLayer === f.label && { backgroundColor: f.activeBg || '#1d4ed8' }]}
            >
              <MaterialIcons name={f.icon as any} size={14} color={activeLayer === f.label ? '#ffffff' : f.color} />
              <Text style={[s.layerChipText, activeLayer === f.label && { color: '#ffffff', fontWeight: 'bold' }]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </SafeAreaView>

      {/* Loading Indicator */}
      {loading && (
        <View style={s.loadingBox}>
          <ActivityIndicator color="#3b82f6" />
        </View>
      )}

      {/* Current Location Button (Above Radar) */}
      <TouchableOpacity 
        style={[s.fab, { bottom: 90, backgroundColor: '#1e293b' }]}
        onPress={handleCenterLocation}
      >
        <MaterialIcons name="my-location" size={24} color="#3b82f6" />
      </TouchableOpacity>

      {/* Discovery Radar FAB */}
      <TouchableOpacity 
        style={s.fab}
        onPress={() => socketClient.getSocket()?.emit('discovery:nearby', { location: currentLocation })}
      >
        <MaterialIcons name="radar" size={28} color="#fff" />
      </TouchableOpacity>

      {/* Bottom Sheet: Selected Location Card */}
      <View style={s.bottomSheet}>
        {selectedCard && (
          <View style={s.locationCard}>
            <View style={s.locationCardHeader}>
              <View style={s.locationCardLeft}>
                <View style={[s.locationIconBox, { backgroundColor: getMarkerColor(selectedCard.type) }]}>
                  <Text style={{ fontSize: 16 }}>📍</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.locationCardTitle} numberOfLines={1}>{selectedCard.title}</Text>
                  <Text style={s.locationCardSub} numberOfLines={1}>{selectedCard.subtitle}</Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => setSelectedCard(null)} style={s.dismissBtn}>
                <MaterialIcons name="close" size={16} color="#94a3b8" />
              </TouchableOpacity>
            </View>
            <View style={s.locationActions}>
              <TouchableOpacity
                style={[s.messageBtn, { backgroundColor: getMarkerColor(selectedCard.type) }]}
                onPress={() => selectedCard?.type === 'user' ? router.push(`/(tabs)/profile/${selectedCard.id}` as any) : router.push('/(tabs)/chats' as any)}
              >
                <Text style={s.messageBtnText}>Interact</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.viewEventBtn} onPress={() => {
                if (routeCoords.length > 0) setRouteCoords([]); // Clear route on dismiss
                Alert.alert('Location Details', 'Coming soon!');
              }}>
                <Text style={s.viewEventBtnText}>View Details →</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const GLASS = {
  backgroundColor: 'rgba(15, 23, 42, 0.85)',
  borderWidth: 1,
  borderColor: 'rgba(255, 255, 255, 0.1)',
};

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#020617' },
  map: { ...StyleSheet.absoluteFillObject },
  topOverlay: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20, paddingTop: 16 },
  searchContainer: {
    marginHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    height: 48,
    borderRadius: 24,
    ...GLASS,
    marginBottom: 8,
  },
  searchInput: {
    flex: 1,
    marginLeft: 10,
    color: '#ffffff',
    fontSize: 14,
  },
  layerRow: { paddingHorizontal: 16, paddingVertical: 4, gap: 8 },
  layerChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 14,
    ...GLASS,
  },
  layerChipText: { fontSize: 12, fontWeight: '600', color: '#94a3b8' },
  loadingBox: {
    position: 'absolute', top: 120, alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.8)', borderRadius: 20, padding: 8,
  },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 16,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#0d59f2',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5, shadowRadius: 8, elevation: 8,
  },
  bottomSheet: { position: 'absolute', bottom: 90, left: 0, right: 0, paddingHorizontal: 16, gap: 10 },
  locationCard: { ...GLASS, borderRadius: 24, padding: 16, gap: 12 },
  locationCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  locationCardLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  locationIconBox: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  locationCardTitle: { fontSize: 14, fontWeight: 'bold', color: '#ffffff' },
  locationCardSub: { fontSize: 11, color: '#64748b' },
  dismissBtn: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center', justifyContent: 'center',
  },
  locationActions: { flexDirection: 'row', gap: 10 },
  messageBtn: {
    flex: 1, borderRadius: 14, paddingVertical: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  messageBtnText: { color: '#ffffff', fontWeight: 'bold', fontSize: 12 },
  viewEventBtn: {
    paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14,
    ...GLASS, alignItems: 'center', justifyContent: 'center',
  },
  viewEventBtnText: { color: '#94a3b8', fontSize: 12, fontWeight: '600' },
});
