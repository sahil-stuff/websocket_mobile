import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView,
  StyleSheet, SafeAreaView, Dimensions, ActivityIndicator, Alert
} from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';
import MapView, { Marker, PROVIDER_DEFAULT } from 'react-native-maps';

const { width, height } = Dimensions.get('window');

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

  // Default region (e.g., San Francisco for demo)
  const [region, setRegion] = useState({
    latitude: 37.7749,
    longitude: -122.4194,
    latitudeDelta: 0.0922,
    longitudeDelta: 0.0421,
  });

  const fetchMapData = async () => {
    try {
      setLoading(true);
      // Matching the WebApp's /map/data endpoint pattern
      // Our mobile endpoint currently maps LOCATION.NEARBY to '/location/nearby' in endpoints.ts
      // But we will pass the layers filter like the webapp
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
  }, [activeLayer]); // Refetch when layer filter changes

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
      {/* Real React Native Map */}
      <MapView
        provider={PROVIDER_DEFAULT}
        style={s.map}
        initialRegion={region}
        onRegionChangeComplete={(r) => setRegion(r)}
        showsUserLocation={true}
        showsMyLocationButton={false}
        showsCompass={false}
        customMapStyle={mapDarkStyle}
      >
        {markers.map((m) => (
          <Marker
            key={m.id}
            coordinate={{ latitude: m.latitude, longitude: m.longitude }}
            onPress={() => setSelectedCard(m)}
          >
            <View style={[s.markerAvatar, { backgroundColor: getMarkerColor(m.type) }]}>
              <Text style={s.markerText}>{m.title.substring(0, 2).toUpperCase()}</Text>
            </View>
            {m.status === 'online' && <View style={[s.markerPresence, { backgroundColor: '#22c55e' }]} />}
          </Marker>
        ))}
      </MapView>

      {/* Top Overlay: Layer Filter Chips */}
      <SafeAreaView style={s.topOverlay}>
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
              <TouchableOpacity style={s.viewEventBtn} onPress={() => Alert.alert('Location Details', 'Coming soon!')}>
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
  topOverlay: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20, paddingTop: 4 },
  layerRow: { paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  layerChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 14,
    ...GLASS,
  },
  layerChipText: { fontSize: 12, fontWeight: '600', color: '#94a3b8' },
  loadingBox: {
    position: 'absolute', top: 80, alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.8)', borderRadius: 20, padding: 8,
  },
  markerAvatar: {
    width: 36, height: 36, borderRadius: 18,
    borderWidth: 2, borderColor: '#ffffff',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5, shadowRadius: 8, elevation: 8,
  },
  markerText: { color: '#ffffff', fontWeight: 'bold', fontSize: 12 },
  markerPresence: {
    position: 'absolute', top: -2, right: -2,
    width: 12, height: 12, borderRadius: 6,
    borderWidth: 2, borderColor: '#020617',
  },
  bottomSheet: { position: 'absolute', bottom: 80, left: 0, right: 0, paddingHorizontal: 16, gap: 10 },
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

// Custom dark map style for react-native-maps
const mapDarkStyle = [
  { "elementType": "geometry", "stylers": [{ "color": "#242f3e" }] },
  { "elementType": "labels.text.fill", "stylers": [{ "color": "#746855" }] },
  { "elementType": "labels.text.stroke", "stylers": [{ "color": "#242f3e" }] },
  { "featureType": "administrative.locality", "elementType": "labels.text.fill", "stylers": [{ "color": "#d59563" }] },
  { "featureType": "poi", "elementType": "labels.text.fill", "stylers": [{ "color": "#d59563" }] },
  { "featureType": "poi.park", "elementType": "geometry", "stylers": [{ "color": "#263c3f" }] },
  { "featureType": "poi.park", "elementType": "labels.text.fill", "stylers": [{ "color": "#6b9a76" }] },
  { "featureType": "road", "elementType": "geometry", "stylers": [{ "color": "#38414e" }] },
  { "featureType": "road", "elementType": "geometry.stroke", "stylers": [{ "color": "#212a37" }] },
  { "featureType": "road", "elementType": "labels.text.fill", "stylers": [{ "color": "#9ca5b3" }] },
  { "featureType": "road.highway", "elementType": "geometry", "stylers": [{ "color": "#746855" }] },
  { "featureType": "road.highway", "elementType": "geometry.stroke", "stylers": [{ "color": "#1f2835" }] },
  { "featureType": "road.highway", "elementType": "labels.text.fill", "stylers": [{ "color": "#f3d19c" }] },
  { "featureType": "transit", "elementType": "geometry", "stylers": [{ "color": "#2f3948" }] },
  { "featureType": "transit.station", "elementType": "labels.text.fill", "stylers": [{ "color": "#d59563" }] },
  { "featureType": "water", "elementType": "geometry", "stylers": [{ "color": "#17263c" }] },
  { "featureType": "water", "elementType": "labels.text.fill", "stylers": [{ "color": "#515c6d" }] },
  { "featureType": "water", "elementType": "labels.text.stroke", "stylers": [{ "color": "#17263c" }] }
];
