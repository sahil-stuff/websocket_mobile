import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, TextInput,
  StyleSheet, SafeAreaView, Dimensions, ActivityIndicator, Keyboard
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { locationApi, eventsApi, businessesApi } from '../../../src/services/locationApi';
import { socketClient } from '../../../src/core/socket/socketClient';
import { LeafletMapView } from '../../../src/components/map/LeafletMapView';
import * as Location from 'expo-location';

const { width } = Dimensions.get('window');

import { LAYER_FILTERS, useMapLayers } from '../../../src/hooks/map/useMapLayers';
import { useMapState } from '../../../src/hooks/map/useMapState';
import { useMapData } from '../../../src/hooks/map/useMapData';
import { useRealTime } from '../../../src/hooks/map/useRealTime';
import { GhostModeBanner } from '../../../src/components/map/GhostModeBanner';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';
import { useTheme } from '../../../src/hooks/useTheme';
import { useToast } from '../../../src/context/ToastContext';

export default function LocationHubScreen() {
  const router = useRouter();
  const { isDark, colors } = useTheme();
  const { showSuccess, showError, showInfo } = useToast();
  const { region, setRegion, currentLocation, handleCenterLocation } = useMapState();
  const { activeLayer, setActiveLayer, getMarkerColor } = useMapLayers();
  const { markers, setMarkers, loading: mapLoading } = useMapData(region, activeLayer);
  const [loading, setLoading] = useState(false);
  const { discoveryResults, activityFeed } = useRealTime(setMarkers, setLoading);
  
  const [selectedCard, setSelectedCard] = useState<any>(null);
  const [routeCoords, setRouteCoords] = useState<[number, number][]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isFabOpen, setIsFabOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [selectedDestination, setSelectedDestination] = useState<{ latitude: number; longitude: number; name: string } | null>(null);
  const [routeInfo, setRouteInfo] = useState<{ distance: string; duration: string } | null>(null);
  const [showRouteSheet, setShowRouteSheet] = useState(false);
  const [routeProfile, setRouteProfile] = useState<'driving' | 'walking' | 'cycling'>('driving');
  const debounceTimer = useRef<NodeJS.Timeout | null>(null);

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
      showError('Current location and destination required.');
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
        showError('Could not find a route to that destination.');
      }
    } catch (e) {
      showError('Failed to fetch route from server.');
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
        showInfo('No places found matching that query.');
      }
    } catch (err) {
      console.log('Search Error', err);
      showError('Could not connect to search service.');
    } finally {
      setLoading(false);
    }
  };

  const handleLongPress = async (coord: { latitude: number; longitude: number }) => {
    if (!currentLocation) {
      showError('Your current location is unknown.');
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
        showError('Could not find a route to that point.');
      }
    } catch (e) {
      showError('Failed to fetch route.');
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

  // getMarkerColor is provided by useMapLayers

  return (
    <SafeAreaView style={[s.root, { backgroundColor: colors.bg, paddingBottom: 80 }]}>
      <LeafletMapView
        region={region}
        currentLocation={currentLocation}
        routeCoords={routeCoords}
        markers={markers}
        onMarkerPress={(marker) => setSelectedCard(marker)}
        onLongPress={handleLongPress}
      />

      <SafeAreaView style={s.topOverlay}>
        <GhostModeBanner />
        {/* Search Bar */}
        <View style={s.searchWrapper}>
          <View style={[s.searchContainer, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
            <MaterialIcons name="search" size={20} color={colors.textMuted} />
            <TextInput 
              style={[s.searchInput, { color: colors.textPrimary }]}
              placeholder="Search places..."
              placeholderTextColor={colors.textMuted}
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
            <View style={[s.suggestionsDropdown, { backgroundColor: colors.modalBg, borderColor: colors.cardBorder }]}>
              <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 200 }}>
                {searchQuery.trim() === '' ? (
                  recentSearches.map((item, idx) => (
                    <TouchableOpacity key={`recent-${idx}`} style={[s.suggestionItem, { borderBottomColor: colors.rowBorder }]} onPress={() => selectSuggestion(item)}>
                      <MaterialIcons name="history" size={20} color={colors.textMuted} />
                      <View style={{ marginLeft: 10, flex: 1 }}>
                        <Text style={[s.suggestionTitle, { color: colors.textPrimary }]} numberOfLines={1}>{item}</Text>
                      </View>
                    </TouchableOpacity>
                  ))
                ) : (
                  searchResults.map((item, idx) => (
                    <TouchableOpacity key={`result-${item.place_id || idx}`} style={[s.suggestionItem, { borderBottomColor: colors.rowBorder }]} onPress={() => selectSuggestion(item)}>
                      <MaterialIcons name="location-on" size={20} color={colors.textMuted} />
                      <View style={{ marginLeft: 10, flex: 1 }}>
                        <Text style={[s.suggestionTitle, { color: colors.textPrimary }]} numberOfLines={1}>{item.name || item.display_name?.split(',')[0] || 'Unknown Place'}</Text>
                        <Text style={[s.suggestionSub, { color: colors.textSecondary }]} numberOfLines={1}>{item.display_name}</Text>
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
              style={[s.layerChip, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }, activeLayer === f.label && { backgroundColor: f.activeBg || '#1d4ed8' }]}
            >
              <MaterialIcons name={f.icon as any} size={14} color={activeLayer === f.label ? '#ffffff' : f.color} />
              <Text style={[s.layerChipText, { color: colors.textSecondary }, activeLayer === f.label && { color: '#ffffff', fontWeight: 'bold' }]}>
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
                showInfo('Location details feature coming soon!');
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
