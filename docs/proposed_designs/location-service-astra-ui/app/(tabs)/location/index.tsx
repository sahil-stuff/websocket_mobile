import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Keyboard } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { locationApi, eventsApi } from '../../../src/services/locationApi';
import { LeafletMapView } from '../../../src/components/map/LeafletMapView';
import { FloatingMapHeader } from '../../../src/components/map/FloatingMapHeader';
import { DiscoverySheet } from '../../../src/components/map/DiscoverySheet';
import { QuickDetailDrawer } from '../../../src/components/map/QuickDetailDrawer';
import { PRIVACY_STORAGE_KEY } from '../../../src/components/map/GhostModeBanner';
import { useMapState } from '../../../src/hooks/map/useMapState';
import { useMapData } from '../../../src/hooks/map/useMapData';
import { useRealTime } from '../../../src/hooks/map/useRealTime';
import { socketClient } from '../../../src/core/socket/socketClient';
import { useToast } from '../../../src/context/ToastContext';
import { ASTRA_MAP, AstraCategoryKey } from '../../../src/theme/astraMapTokens';

const RECENT_SEARCH_KEY = '@astra_recent_map_searches';

export default function LocationHubScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ navLat?: string; navLng?: string; lat?: string; lng?: string; navName?: string }>();
  const { showSuccess, showError, showInfo } = useToast();

  const { region, setRegion, currentLocation, heading, handleCenterLocation, centerTrigger } = useMapState();
  const [enabledCategories, setEnabledCategories] = useState<Set<AstraCategoryKey>>(
    () => new Set<AstraCategoryKey>(['hotspots', 'events', 'deals', 'users'])
  );

  // Map multi-select categories to backend layer query
  const activeLayer = useMemo(() => {
    if (enabledCategories.size === 0 || enabledCategories.has('hotspots') || enabledCategories.size > 1) return 'All';
    const only = Array.from(enabledCategories)[0];
    if (only === 'events') return 'Events';
    if (only === 'deals') return 'Business';
    if (only === 'dating') return 'Dating';
    if (only === 'users') return 'Users';
    return 'All';
  }, [enabledCategories]);

  const { markers, setMarkers, loading: mapLoading, error: mapError, fetchMapData } = useMapData(region, activeLayer);
  const [searchLoading, setSearchLoading] = useState(false);
  const { discoveryResults, activityFeed } = useRealTime(setMarkers, setSearchLoading);

  const [selectedEntity, setSelectedEntity] = useState<any>(null);
  const [routeCoords, setRouteCoords] = useState<[number, number][]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [ghostMode, setGhostMode] = useState(false);
  const [ghostPending, setGhostPending] = useState(false);
  const [zoomTrigger, setZoomTrigger] = useState(0);
  const [zoomMode, setZoomMode] = useState<'in' | 'out'>('in');
  const [connectionState, setConnectionState] = useState<'connected' | 'reconnecting' | 'offline'>('connected');

  useFocusEffect(
    useCallback(() => {
      fetchMapData(true);
      AsyncStorage.getItem(PRIVACY_STORAGE_KEY)
        .then((raw) => {
          if (raw) setGhostMode(Boolean(JSON.parse(raw).ghostMode));
        })
        .catch(() => {});
    }, [fetchMapData])
  );

  useEffect(() => {
    AsyncStorage.getItem(RECENT_SEARCH_KEY)
      .then((raw) => {
        if (raw) setRecentSearches(JSON.parse(raw));
      })
      .catch(() => {});

    const updateConn = (sock: any) => {
      if (!sock) return setConnectionState('offline');
      setConnectionState(sock.connected ? 'connected' : 'reconnecting');
    };
    updateConn(socketClient.getSocket());
    return socketClient.onSocketChange(updateConn);
  }, []);

  // Support both navLat/navLng and lat/lng query params (from History / Events / Business)
  useEffect(() => {
    const rawLat = params.navLat ?? params.lat;
    const rawLng = params.navLng ?? params.lng;
    const lat = rawLat ? Number(rawLat) : NaN;
    const lng = rawLng ? Number(rawLng) : NaN;
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      setRegion((prev) => ({ ...prev, latitude: lat, longitude: lng }));
      if (params.navName) {
        setSelectedEntity({ id: `nav-${lat}-${lng}`, title: params.navName, latitude: lat, longitude: lng, type: 'business' });
      }
    }
  }, [params.navLat, params.navLng, params.lat, params.lng, params.navName, setRegion]);

  // Filter visible markers locally by enabledCategories
  const visibleMarkers = useMemo(() => {
    if (enabledCategories.size === 0) return [];
    if (enabledCategories.has('hotspots')) return markers;
    return markers.filter((m) => {
      const t = String(m.type || '').toLowerCase();
      if (enabledCategories.has('events') && t.includes('event')) return true;
      if (enabledCategories.has('deals') && (t.includes('business') || t.includes('deal'))) return true;
      if (enabledCategories.has('dating') && t.includes('dating')) return true;
      if (enabledCategories.has('users') && (t.includes('user') || t.includes('friend'))) return true;
      return false;
    });
  }, [markers, enabledCategories]);

  const categoryCounts = useMemo(() => {
    const counts: Partial<Record<AstraCategoryKey, number>> = { hotspots: markers.length, events: 0, deals: 0, dating: 0, users: 0 };
    markers.forEach((m) => {
      const t = String(m.type || '').toLowerCase();
      if (t.includes('event')) counts.events = (counts.events || 0) + 1;
      else if (t.includes('business') || t.includes('deal')) counts.deals = (counts.deals || 0) + 1;
      else if (t.includes('dating')) counts.dating = (counts.dating || 0) + 1;
      else counts.users = (counts.users || 0) + 1;
    });
    return counts;
  }, [markers]);

  const handleToggleCategory = (key: AstraCategoryKey) => {
    setEnabledCategories((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleToggleGhostMode = async () => {
    const next = !ghostMode;
    setGhostMode(next);
    setGhostPending(true);
    try {
      await locationApi.updatePrivacy({ ghostMode: next, fuzzyLocation: next, fuzzyRadius: 1000 });
      const raw = await AsyncStorage.getItem(PRIVACY_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      await AsyncStorage.setItem(PRIVACY_STORAGE_KEY, JSON.stringify({ ...parsed, ghostMode: next }));
      showInfo(next ? 'Ghost Mode enabled — you are hidden from the map.' : 'Ghost Mode off — live visibility resumed.');
    } catch {
      setGhostMode(!next);
      showError('Could not update Ghost Mode. Check connection and retry.');
    } finally {
      setGhostPending(false);
    }
  };

  const handleSearchTextChange = async (text: string) => {
    setSearchQuery(text);
    setShowSuggestions(true);
    if (text.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    try {
      const res = await locationApi.searchPlaces(text.trim(), region.latitude, region.longitude);
      const list = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : Array.isArray(res?.places) ? res.places : [];
      setSearchResults(list);
    } catch {
      setSearchResults([]);
    }
  };

  const handleSelectSuggestion = (item: any) => {
    Keyboard.dismiss();
    setShowSuggestions(false);
    const label = typeof item === 'string' ? item : item.name || item.display_name?.split(',')[0] || 'Place';
    setSearchQuery(label);
    const updatedRecent = [label, ...recentSearches.filter((r) => r !== label)].slice(0, 8);
    setRecentSearches(updatedRecent);
    AsyncStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(updatedRecent)).catch(() => {});

    const lat = Number(item?.lat ?? item?.latitude ?? item?.location?.coordinates?.[1]);
    const lng = Number(item?.lon ?? item?.lng ?? item?.longitude ?? item?.location?.coordinates?.[0]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      setRegion((prev) => ({ ...prev, latitude: lat, longitude: lng }));
      setSelectedEntity({ id: `search-${lat}-${lng}`, title: label, subtitle: item.display_name, latitude: lat, longitude: lng, type: 'business' });
    }
  };

  const handleNavigateTo = async (entity: any) => {
    if (!currentLocation || typeof entity?.latitude !== 'number' || typeof entity?.longitude !== 'number') {
      showError('Waiting for your GPS fix to calculate route.');
      return;
    }
    try {
      const res = await locationApi.getRoute(
        { lat: currentLocation.latitude, lng: currentLocation.longitude },
        { lat: entity.latitude, lng: entity.longitude },
        'driving'
      );
      const coords = res?.route?.coordinates || res?.coordinates || res?.data?.coordinates;
      if (Array.isArray(coords) && coords.length > 0) {
        setRouteCoords(coords);
        showSuccess(`Route ready to ${entity.title || 'destination'}`);
      } else {
        setRouteCoords([
          [currentLocation.latitude, currentLocation.longitude],
          [entity.latitude, entity.longitude],
        ]);
      }
    } catch {
      setRouteCoords([
        [currentLocation.latitude, currentLocation.longitude],
        [entity.latitude, entity.longitude],
      ]);
      showInfo('Showing direct path (routing service unavailable).');
    }
  };

  const handlePrimaryAction = async (entity: any) => {
    const t = String(entity?.type || '').toLowerCase();
    if (t.includes('event') && entity.id) {
      try {
        await eventsApi.rsvp(entity.id);
        showSuccess(`RSVP confirmed for ${entity.title || 'event'}`);
      } catch {
        showError('Could not complete RSVP right now.');
      }
      return;
    }
    if (t.includes('dating')) {
      router.push('/(tabs)/location/dating' as any);
      return;
    }
    await handleNavigateTo(entity);
  };

  return (
    <View style={s.container}>
      <LeafletMapView
        region={region}
        currentLocation={currentLocation}
        routeCoords={routeCoords}
        markers={visibleMarkers}
        heading={heading}
        zoomTrigger={zoomTrigger}
        zoomMode={zoomMode}
        centerTrigger={centerTrigger}
        onRegionChangeComplete={(nextRegion) => setRegion(nextRegion)}
        onMarkerPress={(marker) => {
          setShowSuggestions(false);
          setSelectedEntity(marker);
        }}
      />

      {/* Top Glass Floating Header + CategoryToolbar (Zero Overlap) */}
      <FloatingMapHeader
        searchQuery={searchQuery}
        onSearchTextChange={handleSearchTextChange}
        onSubmitSearch={() => {
          if (searchResults[0]) handleSelectSuggestion(searchResults[0]);
        }}
        onFocusSearch={() => setShowSuggestions(true)}
        onClearSearch={() => {
          setSearchQuery('');
          setSearchResults([]);
          setShowSuggestions(false);
        }}
        showSuggestions={showSuggestions}
        recentSearches={recentSearches}
        searchResults={searchResults}
        onSelectSuggestion={handleSelectSuggestion}
        ghostMode={ghostMode}
        ghostPending={ghostPending}
        onToggleGhostMode={handleToggleGhostMode}
        onRecenter={handleCenterLocation}
        connectionState={connectionState}
        enabledCategories={enabledCategories}
        onToggleCategory={handleToggleCategory}
        categoryCounts={categoryCounts}
      />

      {/* Right-side Compact Zoom Controls */}
      <View style={s.zoomStack}>
        <TouchableOpacity
          style={s.zoomBtn}
          accessibilityLabel="Zoom in"
          onPress={() => {
            setZoomMode('in');
            setZoomTrigger((n) => n + 1);
          }}
        >
          <MaterialIcons name="add" size={20} color={ASTRA_MAP.textPrimary} />
        </TouchableOpacity>
        <View style={s.zoomDivider} />
        <TouchableOpacity
          style={s.zoomBtn}
          accessibilityLabel="Zoom out"
          onPress={() => {
            setZoomMode('out');
            setZoomTrigger((n) => n + 1);
          }}
        >
          <MaterialIcons name="remove" size={20} color={ASTRA_MAP.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* Active Route Clear Pill */}
      {routeCoords.length > 0 && (
        <TouchableOpacity style={s.clearRoutePill} onPress={() => setRouteCoords([])}>
          <MaterialIcons name="close" size={14} color={ASTRA_MAP.textPrimary} />
          <Text style={s.clearRouteText}>Clear Route</Text>
        </TouchableOpacity>
      )}

      {/* Bottom DiscoverySheet (Auto-collapses when QuickDetailDrawer is open) */}
      <DiscoverySheet
        markers={visibleMarkers}
        discoveryResults={discoveryResults}
        activityFeed={activityFeed}
        mapLoading={mapLoading || searchLoading}
        mapError={mapError}
        onRetry={() => fetchMapData(true)}
        hidden={Boolean(selectedEntity)}
        onSelectEntity={(entity) => {
          setSelectedEntity(entity);
          if (typeof entity?.latitude === 'number' && typeof entity?.longitude === 'number') {
            setRegion((prev) => ({ ...prev, latitude: entity.latitude, longitude: entity.longitude }));
          }
        }}
      />

      {/* QuickDetailDrawer (Single Active Entity, Zero Clipping) */}
      <QuickDetailDrawer
        entity={selectedEntity}
        onClose={() => setSelectedEntity(null)}
        onNavigateTo={handleNavigateTo}
        onPrimaryAction={handlePrimaryAction}
        onSave={() => showSuccess(`Saved ${selectedEntity?.title || 'place'}`)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ASTRA_MAP.canvas,
  },
  zoomStack: {
    position: 'absolute',
    right: 12,
    top: 124,
    backgroundColor: ASTRA_MAP.surface,
    borderRadius: ASTRA_MAP.radiusCard,
    borderWidth: 1,
    borderColor: ASTRA_MAP.borderStrong,
    overflow: 'hidden',
    zIndex: 20,
  },
  zoomBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomDivider: {
    height: 1,
    backgroundColor: ASTRA_MAP.border,
  },
  clearRoutePill: {
    position: 'absolute',
    left: 12,
    top: 124,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: ASTRA_MAP.radiusPill,
    backgroundColor: ASTRA_MAP.surfaceSolid,
    borderWidth: 1,
    borderColor: ASTRA_MAP.event,
    zIndex: 20,
  },
  clearRouteText: {
    color: ASTRA_MAP.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
});
