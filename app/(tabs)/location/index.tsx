import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, TextInput,
  StyleSheet, SafeAreaView, Dimensions, ActivityIndicator, Alert, Keyboard
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { locationApi, eventsApi, businessesApi } from '../../../src/services/locationApi';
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
  const [isFabOpen, setIsFabOpen] = useState(false);

  // Autocomplete & Navigation State
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [selectedDestination, setSelectedDestination] = useState<{ latitude: number; longitude: number; name: string } | null>(null);
  const [routeInfo, setRouteInfo] = useState<{ distance: string; duration: string } | null>(null);
  const [showRouteSheet, setShowRouteSheet] = useState(false);
  const [routeProfile, setRouteProfile] = useState<'driving' | 'walking' | 'cycling'>('driving');
  const debounceTimer = useRef<NodeJS.Timeout | null>(null);

  // Live Activity Feed State
  const [activityFeed, setActivityFeed] = useState<{ id: number; emoji: string; text: string; time: string }[]>([]);
  const activityIdRef = useRef(0);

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
      const res = await locationApi.getNearby({ 
        lat: region.latitude, 
        lng: region.longitude, 
        radius: 10000, 
        layers: layerParam 
      });
      
      const data = res.data || res || [];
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
    const loadRecentSearches = async () => {
      try {
        const stored = await AsyncStorage.getItem('@recent_searches');
        if (stored) {
          setRecentSearches(JSON.parse(stored));
        }
      } catch (err) {
        console.error('Failed to load recent searches', err);
      }
    };
    loadRecentSearches();
  }, []);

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

    // Live activity listeners
    const handleNearbyEvent = (data: any) => {
      const id = activityIdRef.current++;
      setActivityFeed(prev => [{ id, emoji: '🎉', text: `New event: ${data.title || 'Happening'} nearby`, time: 'Just now' }, ...prev].slice(0, 10));
    };
    const handleVoiceRoomCreated = (data: any) => {
      const id = activityIdRef.current++;
      setActivityFeed(prev => [{ id, emoji: '🎤', text: `${data.hostName || 'Someone'} started a Voice Room`, time: 'Just now' }, ...prev].slice(0, 10));
    };
    const handleFriendNearby = (data: any) => {
      const id = activityIdRef.current++;
      setActivityFeed(prev => [{ id, emoji: '👋', text: `${data.name || 'A friend'} is nearby`, time: 'Just now' }, ...prev].slice(0, 10));
    };

    socket.on('events:nearby', handleNearbyEvent);
    socket.on('voice-room:created', handleVoiceRoomCreated);
    socket.on('friend:nearby', handleFriendNearby);

    return () => {
      socket.off('user:location-update', handleUserLocationUpdate);
      socket.off('discovery:results', handleDiscoveryResults);
      socket.off('events:nearby', handleNearbyEvent);
      socket.off('voice-room:created', handleVoiceRoomCreated);
      socket.off('friend:nearby', handleFriendNearby);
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

  const onSearchTextChange = (text: string) => {
    setSearchQuery(text);
    setShowSuggestions(true);
    
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    
    if (!text.trim()) {
      setSearchResults([]);
      return;
    }
    
    debounceTimer.current = setTimeout(async () => {
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(text)}&limit=5`, {
          headers: {
            'User-Agent': 'WebSocketMobileApp/1.0',
            'Accept-Language': 'en-US,en;q=0.9'
          }
        });
        const data = await res.json();
        setSearchResults(data || []);
      } catch (err) {
        console.log('Autocomplete Error', err);
      }
    }, 300);
  };

  const selectSuggestion = async (place: any) => {
    Keyboard.dismiss();
    setShowSuggestions(false);
    
    const placeName = place.display_name || place.name || place;
    setSearchQuery(typeof place === 'string' ? place : placeName);
    
    if (typeof place !== 'string') {
      const lat = parseFloat(place.lat);
      const lon = parseFloat(place.lon);
      
      setRegion(r => ({ ...r, latitude: lat, longitude: lon }));
      setSelectedDestination({ latitude: lat, longitude: lon, name: placeName });
    }
    
    try {
      const newRecent = [placeName, ...recentSearches.filter(s => s !== placeName)].slice(0, 5);
      setRecentSearches(newRecent);
      await AsyncStorage.setItem('@recent_searches', JSON.stringify(newRecent));
    } catch (e) {
      console.log('Error saving recent searches', e);
    }
  };

  const handleNavigate = async () => {
    if (!selectedDestination || !currentLocation) {
      Alert.alert('Cannot Navigate', 'Current location and destination required.');
      return;
    }
    try {
      setLoading(true);
      const res = await axiosClient.get(ENDPOINTS.MAP.ROUTE, {
        params: {
          from: `${currentLocation.latitude},${currentLocation.longitude}`,
          to: `${selectedDestination.latitude},${selectedDestination.longitude}`,
          profile: routeProfile,
        }
      });

      const routeData = res.data?.data || res.data;
      // Backend returns geometry.coordinates as [lng, lat] pairs
      const geomCoords = routeData?.geometry?.coordinates || [];
      if (geomCoords.length > 0) {
        const mapped: [number, number][] = geomCoords.map((c: number[]) => [c[1], c[0]]);
        setRouteCoords(mapped);

        const dist = routeData.distance ? `${(routeData.distance / 1000).toFixed(1)} km` : 'Unknown';
        const dur  = routeData.duration ? `${Math.ceil(routeData.duration / 60)} min` : 'Unknown';
        setRouteInfo({ distance: dist, duration: dur });
        setShowRouteSheet(true);
      } else {
        Alert.alert('Routing', 'Could not find a route to that destination.');
      }
    } catch (e) {
      Alert.alert('Routing Error', 'Failed to fetch route from server.');
    } finally {
      setLoading(false);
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
      const res = await axiosClient.get(ENDPOINTS.MAP.ROUTE, {
        params: {
          from: `${currentLocation.latitude},${currentLocation.longitude}`,
          to: `${coord.latitude},${coord.longitude}`,
          profile: routeProfile,
        }
      });

      const routeData = res.data?.data || res.data;
      const geomCoords = routeData?.geometry?.coordinates || [];
      if (geomCoords.length > 0) {
        const mapped: [number, number][] = geomCoords.map((c: number[]) => [c[1], c[0]]);
        setRouteCoords(mapped);

        const dist = routeData.distance ? `${(routeData.distance / 1000).toFixed(1)} km` : 'Unknown';
        const dur  = routeData.duration ? `${Math.ceil(routeData.duration / 60)} min` : 'Unknown';
        setRouteInfo({ distance: dist, duration: dur });
        setShowRouteSheet(true);
        setSelectedDestination({ latitude: coord.latitude, longitude: coord.longitude, name: 'Selected Point' });
      } else {
        Alert.alert('Routing', 'Could not find a route to that point.');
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
    <SafeAreaView style={[s.root, { paddingBottom: 80 }]}>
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
        <View style={s.searchWrapper}>
          <View style={s.searchContainer}>
            <MaterialIcons name="search" size={20} color="#94a3b8" />
            <TextInput 
              style={s.searchInput}
              placeholder="Search places..."
              placeholderTextColor="#64748b"
              value={searchQuery}
              onChangeText={onSearchTextChange}
              onSubmitEditing={handleSearch}
              onFocus={() => setShowSuggestions(true)}
            />
            {selectedDestination && (
              <TouchableOpacity onPress={handleNavigate} style={{ padding: 4 }}>
                <MaterialIcons name="directions" size={24} color="#3b82f6" />
              </TouchableOpacity>
            )}
          </View>

          {/* Suggestions Dropdown */}
          {showSuggestions && (searchQuery.trim() === '' ? recentSearches.length > 0 : searchResults.length > 0) && (
            <View style={s.suggestionsDropdown}>
              <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 200 }}>
                {searchQuery.trim() === '' ? (
                  recentSearches.map((item, idx) => (
                    <TouchableOpacity key={`recent-${idx}`} style={s.suggestionItem} onPress={() => selectSuggestion(item)}>
                      <MaterialIcons name="history" size={20} color="#64748b" />
                      <View style={{ marginLeft: 10, flex: 1 }}>
                        <Text style={s.suggestionTitle} numberOfLines={1}>{item}</Text>
                      </View>
                    </TouchableOpacity>
                  ))
                ) : (
                  searchResults.map((item, idx) => (
                    <TouchableOpacity key={`result-${item.place_id || idx}`} style={s.suggestionItem} onPress={() => selectSuggestion(item)}>
                      <MaterialIcons name="location-on" size={20} color="#64748b" />
                      <View style={{ marginLeft: 10, flex: 1 }}>
                        <Text style={s.suggestionTitle} numberOfLines={1}>{item.name || item.display_name?.split(',')[0] || 'Unknown Place'}</Text>
                        <Text style={s.suggestionSub} numberOfLines={1}>{item.display_name}</Text>
                      </View>
                    </TouchableOpacity>
                  ))
                )}
              </ScrollView>
            </View>
          )}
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

      {/* Nearby People Badge */}
      {markers.length > 0 && (
        <View style={s.nearbyBadge}>
          <MaterialIcons name="people" size={14} color="#3b82f6" />
          <Text style={s.nearbyBadgeText}>{markers.length} nearby</Text>
        </View>
      )}

      {/* Live Activity Feed */}
      {activityFeed.length > 0 && (
        <View style={s.activityFeedContainer}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}>
            {activityFeed.map(item => (
              <View key={item.id} style={s.activityCard}>
                <Text style={{ fontSize: 20 }}>{item.emoji}</Text>
                <Text style={s.activityText} numberOfLines={2}>{item.text}</Text>
                <Text style={s.activityTime}>{item.time}</Text>
              </View>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Current Location Button (Above Radar) */}
      <TouchableOpacity 
        style={[s.fab, { bottom: 160, backgroundColor: '#1e293b' }]}
        onPress={handleCenterLocation}
      >
        <MaterialIcons name="my-location" size={24} color="#3b82f6" />
      </TouchableOpacity>

      {/* Map Services FAB Menu */}
      {isFabOpen && (
        <>
          <TouchableOpacity 
            style={[s.fabItem, { bottom: 290, backgroundColor: '#f59e0b' }]}
            onPress={() => { setIsFabOpen(false); router.push('/(tabs)/location/business' as any); }}
          >
            <MaterialIcons name="storefront" size={20} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity 
            style={[s.fabItem, { bottom: 230, backgroundColor: '#ec4899' }]}
            onPress={() => { setIsFabOpen(false); router.push('/(tabs)/location/dating' as any); }}
          >
            <MaterialIcons name="favorite" size={20} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity 
            style={[s.fabItem, { bottom: 170, backgroundColor: '#22c55e' }]}
            onPress={() => { setIsFabOpen(false); router.push('/(tabs)/events' as any); }}
          >
            <MaterialIcons name="event" size={20} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity 
            style={[s.fabItem, { bottom: 110, backgroundColor: '#6366f1' }]}
            onPress={() => { setIsFabOpen(false); router.push('/(tabs)/location/geofences' as any); }}
          >
            <MaterialIcons name="radar" size={20} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity 
            style={[s.fabItem, { bottom: 50, backgroundColor: '#94a3b8' }]}
            onPress={() => { setIsFabOpen(false); router.push('/(tabs)/location/privacy' as any); }}
          >
            <MaterialIcons name="shield" size={20} color="#fff" />
          </TouchableOpacity>
        </>
      )}

      {/* Main Map Services FAB - Updated */}
      <TouchableOpacity 
        style={[s.fab, { backgroundColor: isFabOpen ? '#1e293b' : '#0d59f2' }]}
        onPress={() => setIsFabOpen(!isFabOpen)}
      >
        <MaterialIcons name={isFabOpen ? "close" : "add"} size={28} color="#fff" />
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

      {/* Route Bottom Sheet */}
      {showRouteSheet && routeInfo && selectedDestination && (
        <View style={[s.bottomSheet, { bottom: 180 }]}>
          <View style={s.locationCard}>
            {/* Travel Mode Selector */}
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              {([
                { key: 'driving', icon: 'directions-car', label: 'Drive' },
                { key: 'walking', icon: 'directions-walk', label: 'Walk' },
                { key: 'cycling', icon: 'directions-bike', label: 'Cycle' },
              ] as const).map((mode) => (
                <TouchableOpacity
                  key={mode.key}
                  style={[
                    { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
                    routeProfile === mode.key
                      ? { backgroundColor: '#3b82f6', borderColor: '#3b82f6' }
                      : { backgroundColor: 'rgba(255,255,255,0.06)', borderColor: 'rgba(255,255,255,0.1)' }
                  ]}
                  onPress={() => {
                    setRouteProfile(mode.key);
                    handleNavigate();
                  }}
                >
                  <MaterialIcons name={mode.icon as any} size={16} color={routeProfile === mode.key ? '#fff' : '#94a3b8'} />
                  <Text style={{ color: routeProfile === mode.key ? '#fff' : '#94a3b8', fontSize: 12, fontWeight: '600' }}>{mode.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={s.locationCardHeader}>
              <View style={s.locationCardLeft}>
                <View style={[s.locationIconBox, { backgroundColor: '#3b82f6' }]}>
                  <MaterialIcons name="directions" size={20} color="#fff" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.locationCardTitle} numberOfLines={1}>To: {selectedDestination.name}</Text>
                  <Text style={s.locationCardSub} numberOfLines={1}>
                    {routeInfo.duration} • {routeInfo.distance}
                  </Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => { setShowRouteSheet(false); setRouteCoords([]); }} style={s.dismissBtn}>
                <MaterialIcons name="close" size={16} color="#94a3b8" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const GLASS = {
  backgroundColor: 'rgba(15, 23, 42, 0.84)',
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
  searchWrapper: {
    zIndex: 100,
  },
  suggestionsDropdown: {
    marginHorizontal: 16,
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    borderRadius: 16,
    paddingVertical: 8,
    position: 'absolute',
    top: 52,
    left: 0,
    right: 0,
    ...GLASS,
  },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  suggestionTitle: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  suggestionSub: {
    color: '#64748b',
    fontSize: 12,
    marginTop: 2,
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
    bottom: 88,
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
  bottomSheet: { position: 'absolute', bottom: 160, left: 0, right: 0, paddingHorizontal: 16, gap: 10 },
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
  fabItem: {
    position: 'absolute',
    right: 22,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3, shadowRadius: 4, elevation: 6,
  },
  nearbyBadge: {
    position: 'absolute',
    top: 130,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.3)',
    zIndex: 30,
  },
  nearbyBadgeText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '600',
  },
  activityFeedContainer: {
    position: 'absolute',
    bottom: 230,
    left: 0,
    right: 0,
    zIndex: 20,
  },
  activityCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 16,
    padding: 12,
    width: 180,
    gap: 4,
  },
  activityText: {
    color: '#e2e8f0',
    fontSize: 12,
    fontWeight: '500',
  },
  activityTime: {
    color: '#475569',
    fontSize: 10,
  },
});
