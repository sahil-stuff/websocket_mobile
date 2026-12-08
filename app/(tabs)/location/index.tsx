import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, TextInput,
  StyleSheet, SafeAreaView, Dimensions, ActivityIndicator, Keyboard, Modal, FlatList
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { locationApi, eventsApi, businessesApi } from '../../../src/services/locationApi';
import { socketClient } from '../../../src/core/socket/socketClient';
import { LeafletMapView } from '../../../src/components/map/LeafletMapView';
import { speakText, stopSpeech } from '../../../src/utils/speechHelper';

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
import { startExternalNavigation } from '../../../src/utils/navigationHelper';

export default function LocationHubScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ navLat?: string; navLng?: string; navName?: string }>();
  const { isDark, colors } = useTheme();
  const { showSuccess, showError, showInfo } = useToast();
  const { region, setRegion, currentLocation, heading, speed, handleCenterLocation, centerTrigger } = useMapState();
  const { activeLayer, setActiveLayer, getMarkerColor } = useMapLayers();
  const { markers, setMarkers, loading: mapLoading, fetchMapData } = useMapData(region, activeLayer);
  const [loading, setLoading] = useState(false);
  const { discoveryResults, activityFeed } = useRealTime(setMarkers, setLoading);

  useFocusEffect(
    useCallback(() => {
      fetchMapData(true);
    }, [fetchMapData])
  );
  
  const [selectedCard, setSelectedCard] = useState<any>(null);
  const [routeCoords, setRouteCoords] = useState<[number, number][]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isFabOpen, setIsFabOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [selectedDestination, setSelectedDestination] = useState<{ latitude: number; longitude: number; name: string } | null>(null);
  const [originLocation, setOriginLocation] = useState<{ latitude: number; longitude: number; name: string } | null>(null);
  const [routeInfo, setRouteInfo] = useState<{ distance: string; duration: string; arrivalTime?: string } | null>(null);
  const [showRouteSheet, setShowRouteSheet] = useState(false);
  const [routeProfile, setRouteProfile] = useState<'driving' | 'walking' | 'cycling'>('driving');

  // Organic Maps Navigation State
  const [isNavigating, setIsNavigating] = useState(false);
  const [routeSteps, setRouteSteps] = useState<any[]>([]);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [showStepsDrawer, setShowStepsDrawer] = useState(false);
  const [savedPlaces, setSavedPlaces] = useState<string[]>([]);
  const [isVoiceMuted, setIsVoiceMuted] = useState(false);
  const [alternateRoutes, setAlternateRoutes] = useState<any[]>([]);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);

  // Item Details Modal & Creator Editing State
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategory, setEditCategory] = useState('');

  // IRC Relay Chat Modal State
  const [showIrcChat, setShowIrcChat] = useState(false);
  const [ircChannel, setIrcChannel] = useState('');
  const [ircMessages, setIrcMessages] = useState<Array<{ id: string; user: string; text: string; time: string; isSystem?: boolean }>>([]);
  const [ircInputText, setIrcInputText] = useState('');

  const handleOpenDetails = (item: any) => {
    if (!item) return;
    setSelectedCard(item);

    const raw = item.raw || item;
    const isEvent = item.type === 'event' || raw.type === 'event' || raw.startDate !== undefined || raw.date !== undefined || (raw.attendees && Array.isArray(raw.attendees));
    const eventId = raw._id || item.id || item._id;

    if (isEvent && eventId) {
      router.push({
        pathname: '/events/[id]',
        params: { id: String(eventId) }
      });
      return;
    }

    setEditTitle(item.title || item.name || '');
    setEditDescription(item.subtitle || item.description || item.raw?.description || 'No detailed description provided.');
    setEditCategory(item.type || 'event');
    setIsEditingDetails(false);
    setShowDetailsModal(true);
  };

  const handleSaveDetails = () => {
    if (!selectedCard) return;
    const updated = {
      ...selectedCard,
      title: editTitle,
      subtitle: editDescription,
      type: editCategory
    };
    setSelectedCard(updated);
    setMarkers(prev => prev.map(m => m.id === selectedCard.id ? { ...m, ...updated } : m));
    setIsEditingDetails(false);
    showSuccess('Details updated successfully!');
  };

  const handleOpenIrcChat = (item: any) => {
    if (!item) return;
    const rawName = item.title || item.name || 'general';
    const cleanChan = '#' + String(rawName).toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-');
    setIrcChannel(cleanChan);

    const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setIrcMessages([
      { id: '1', user: 'System', text: `*** Joined IRC channel ${cleanChan} ***`, time: nowStr, isSystem: true },
      { id: '2', user: 'System', text: `*** Topic: ${rawName} • Real-time map location stream ***`, time: nowStr, isSystem: true },
      { id: '3', user: 'IRC_Bot', text: `Welcome to ${rawName}'s IRC channel! Feel free to leave messages for nearby users.`, time: nowStr }
    ]);

    socketClient.getSocket()?.emit('join:room', { room: cleanChan });
    setShowIrcChat(true);
  };

  const handleSendIrcMessage = () => {
    if (!ircInputText.trim()) return;
    const text = ircInputText.trim();
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const newMsg = {
      id: Date.now().toString(),
      user: 'You',
      text,
      time: timeStr
    };
    setIrcMessages(prev => [...prev, newMsg]);
    socketClient.getSocket()?.emit('chat:message', { room: ircChannel, text });
    setIrcInputText('');
  };

  const [zoomTrigger, setZoomTrigger] = useState(0);
  const [zoomMode, setZoomMode] = useState<'in' | 'out'>('in');

  const handleZoomIn = () => {
    setZoomMode('in');
    setZoomTrigger(Date.now());
  };

  const handleZoomOut = () => {
    setZoomMode('out');
    setZoomTrigger(Date.now());
  };

  const debounceTimer = useRef<NodeJS.Timeout | null>(null);
  const lastSpokenStepRef = useRef<number>(-1);
  const offRouteCountRef = useRef<number>(0);

  const calculateDistanceMeters = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 6371000;
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  const speakInstruction = (text: string) => {
    if (isVoiceMuted || !text) return;
    speakText(text);
  };

  useEffect(() => {
    const loadRecentSearches = async () => {
      try {
        const stored = await AsyncStorage.getItem('@recent_searches');
        if (stored) setRecentSearches(JSON.parse(stored));
        const storedSaved = await AsyncStorage.getItem('@saved_places');
        if (storedSaved) setSavedPlaces(JSON.parse(storedSaved));
      } catch (err) {
        console.error('Failed to load storage', err);
      }
    };
    loadRecentSearches();
  }, []);

  useEffect(() => {
    if (params.navLat && params.navLng) {
      const lat = parseFloat(params.navLat);
      const lng = parseFloat(params.navLng);
      if (!isNaN(lat) && !isNaN(lng)) {
        const dest = { latitude: lat, longitude: lng, name: params.navName || 'Destination' };
        setRegion(r => ({ ...r, latitude: lat, longitude: lng }));
        setSelectedDestination(dest);
        if (currentLocation) {
          handleNavigate(dest);
        }
      }
    }
  }, [params.navLat, params.navLng, currentLocation]);

  // Voice TTS, Step Advancement & Auto Off-Route Recalculation Loop
  useEffect(() => {
    if (!isNavigating || !currentLocation) return;

    // 1. Speak maneuver instruction when step changes
    if (routeSteps.length > 0 && currentStepIndex !== lastSpokenStepRef.current) {
      lastSpokenStepRef.current = currentStepIndex;
      const step = routeSteps[currentStepIndex];
      const text = formatStepInstruction(step);
      speakInstruction(text);
    }

    // 2. Auto Step Advancement: check proximity to next maneuver point
    if (routeSteps.length > 0 && currentStepIndex < routeSteps.length - 1) {
      const nextStep = routeSteps[currentStepIndex + 1];
      const stepLat = nextStep?.location?.lat || nextStep?.coordinates?.[1];
      const stepLng = nextStep?.location?.lng || nextStep?.coordinates?.[0];
      if (stepLat && stepLng) {
        const distToNext = calculateDistanceMeters(currentLocation.latitude, currentLocation.longitude, stepLat, stepLng);
        if (distToNext <= 35) {
          setCurrentStepIndex(prev => prev + 1);
        }
      }
    }

    // 3. Auto Off-Route Recalculation: check distance to polyline
    if (routeCoords.length > 0 && selectedDestination) {
      let minDistance = Infinity;
      for (let i = 0; i < routeCoords.length; i += 3) {
        const [pLat, pLng] = routeCoords[i];
        const dist = calculateDistanceMeters(currentLocation.latitude, currentLocation.longitude, pLat, pLng);
        if (dist < minDistance) minDistance = dist;
      }

      if (minDistance > 75) {
        offRouteCountRef.current += 1;
        if (offRouteCountRef.current >= 2) {
          offRouteCountRef.current = 0;
          showInfo('Off route. Recalculating route...');
          speakInstruction('Off route. Recalculating route');
          handleNavigate(selectedDestination);
        }
      } else {
        offRouteCountRef.current = 0;
      }
    }
  }, [isNavigating, currentLocation, currentStepIndex, routeSteps, routeCoords]);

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
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(text)}`, {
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

  const selectAlternateRoute = (index: number) => {
    if (!alternateRoutes[index]) return;
    setSelectedRouteIndex(index);
    const route = alternateRoutes[index];
    const geomCoords = route?.geometry?.coordinates || route?.coords || [];
    const mapped: [number, number][] = geomCoords.map((c: number[]) => [c[1], c[0]]);
    setRouteCoords(mapped);

    const dist = route.distance ? `${(route.distance / 1000).toFixed(1)} km` : 'Unknown';
    const durMins = route.duration ? Math.ceil(route.duration / 60) : 0;
    const dur = durMins > 0 ? `${durMins} min` : 'Unknown';
    const arrivalDate = new Date(Date.now() + (route.duration || 0) * 1000);
    const arrivalTime = arrivalDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    setRouteInfo({ distance: dist, duration: dur, arrivalTime });
    setRouteSteps(route.steps || []);
    setCurrentStepIndex(0);
  };

  const handleNavigate = async (targetDest?: { latitude: number; longitude: number; name: string }) => {
    const dest = targetDest || selectedDestination;
    const startLoc = originLocation || currentLocation;
    if (!dest || !startLoc) {
      showError('Origin and destination location required.');
      return;
    }
    try {
      setLoading(true);
      const res = await axiosClient.get(ENDPOINTS.MAP.ROUTE, {
        params: {
          from: `${startLoc.latitude},${startLoc.longitude}`,
          to: `${dest.latitude},${dest.longitude}`,
          profile: routeProfile,
        }
      });

      const raw = res.data?.data || res.data;
      const routesList = raw?.routes || (raw?.geometry ? [raw] : []);
      setAlternateRoutes(routesList);
      setSelectedRouteIndex(0);

      const routeData = routesList[0] || raw;
      const geomCoords = routeData?.geometry?.coordinates || routeData?.coords || [];
      if (geomCoords.length > 0) {
        const mapped: [number, number][] = geomCoords.map((c: number[]) => [c[1], c[0]]);
        setRouteCoords(mapped);

        const dist = routeData.distance ? `${(routeData.distance / 1000).toFixed(1)} km` : 'Unknown';
        const durMins = routeData.duration ? Math.ceil(routeData.duration / 60) : 0;
        const dur = durMins > 0 ? `${durMins} min` : 'Unknown';

        // Calculate arrival ETA clock time (Organic Maps Style)
        const arrivalDate = new Date(Date.now() + (routeData.duration || 0) * 1000);
        const arrivalTime = arrivalDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        setRouteInfo({ distance: dist, duration: dur, arrivalTime });
        
        const steps = routeData.steps || [];
        setRouteSteps(steps);
        setCurrentStepIndex(0);
        setSelectedDestination(dest);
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
    Keyboard.dismiss();
    setShowSuggestions(false);
    setIsFabOpen(false);
    if (!currentLocation) {
      showError('Your current location is unknown.');
      return;
    }
    const dest = { latitude: coord.latitude, longitude: coord.longitude, name: 'Selected Point' };
    setSelectedDestination(dest);
    await handleNavigate(dest);
  };

  const toggleSavePlace = async (placeId: string) => {
    try {
      let updated: string[];
      if (savedPlaces.includes(placeId)) {
        updated = savedPlaces.filter(id => id !== placeId);
        showInfo('Removed from saved places');
      } else {
        updated = [...savedPlaces, placeId];
        showSuccess('Place saved to bookmarks!');
      }
      setSavedPlaces(updated);
      await AsyncStorage.setItem('@saved_places', JSON.stringify(updated));
    } catch (e) {}
  };

  const getManeuverIcon = (instruction?: string, modifier?: string): any => {
    const str = `${instruction || ''} ${modifier || ''}`.toLowerCase();
    if (str.includes('right') || str.includes('slight right')) return 'turn-right';
    if (str.includes('left') || str.includes('slight left')) return 'turn-left';
    if (str.includes('sharp right')) return 'turn-sharp-right';
    if (str.includes('sharp left')) return 'turn-sharp-left';
    if (str.includes('u-turn') || str.includes('uturn')) return 'u-turn-left';
    if (str.includes('straight') || str.includes('continue')) return 'straight';
    if (str.includes('roundabout') || str.includes('rotary')) return 'change-history';
    if (str.includes('arrive') || str.includes('destination') || str.includes('finish')) return 'place';
    return 'navigation';
  };

  const formatStepInstruction = (step?: any): string => {
    if (!step) return 'Follow highlighted route to destination';
    if (typeof step === 'string') return step;
    if (step.instruction && step.name) return `${step.instruction} on ${step.name}`;
    if (step.instruction) return step.instruction;
    if (step.modifier && step.name) return `Turn ${step.modifier} onto ${step.name}`;
    if (step.modifier) return `Turn ${step.modifier}`;
    if (step.name) return `Proceed on ${step.name}`;
    return 'Follow highlighted route';
  };

  const formatStepDistance = (distMeters?: number): string => {
    if (!distMeters && distMeters !== 0) return '330 m';
    if (distMeters >= 1000) return `${(distMeters / 1000).toFixed(1)} km`;
    return `${Math.round(distMeters)} m`;
  };

  const getCategoryEmoji = (item: any): string => {
    if (!item) return '📍';
    const cat = String(item.category || item.raw?.category || item.type || item.raw?.type || '').toLowerCase();
    const title = String(item.title || item.name || '').toLowerCase();
    const combined = `${cat} ${title}`;

    if (combined.includes('meeting') || combined.includes('room')) return '🤝';
    if (combined.includes('studio') || combined.includes('loft') || combined.includes('creative')) return '🎨';
    if (combined.includes('bike') || combined.includes('cycle') || combined.includes('rental') || combined.includes('helipad')) return '🚲';
    if (combined.includes('office') || combined.includes('coworking')) return '🏢';
    if (combined.includes('music') || combined.includes('concert') || combined.includes('band')) return '🎵';
    if (combined.includes('social') || combined.includes('party') || combined.includes('festival') || combined.includes('meetup')) return '🎉';
    if (combined.includes('nightlife') || combined.includes('bar') || combined.includes('club') || combined.includes('pub') || combined.includes('drinks') || combined.includes('beer')) return '🍻';
    if (combined.includes('tech') || combined.includes('conference') || combined.includes('hackathon') || combined.includes('coding') || combined.includes('developer')) return '💻';
    if (combined.includes('sport') || combined.includes('fitness') || combined.includes('gym') || combined.includes('yoga') || combined.includes('workout')) return '⚽';
    if (combined.includes('food') || combined.includes('dining') || combined.includes('restaurant') || combined.includes('pizza') || combined.includes('burger')) return '🍔';
    if (combined.includes('cafe') || combined.includes('coffee') || combined.includes('bakery') || combined.includes('tea')) return '☕';
    if (combined.includes('art') || combined.includes('museum') || combined.includes('gallery') || combined.includes('theater') || combined.includes('cinema')) return '🎨';
    if (combined.includes('business') || combined.includes('market') || combined.includes('shop') || combined.includes('store') || combined.includes('retail') || combined.includes('mall') || combined.includes('jewelry')) return '🏪';
    if (combined.includes('hotel') || combined.includes('lodging') || combined.includes('resort')) return '🏨';
    if (combined.includes('spa') || combined.includes('salon') || combined.includes('wellness') || combined.includes('beauty')) return '💆';
    if (combined.includes('dating') || combined.includes('romance') || combined.includes('singles')) return '💖';
    if (combined.includes('user') || combined.includes('friend') || combined.includes('profile')) return '👤';
    if (combined.includes('event')) return '🎉';
    return '📍';
  };

  const formatCardDistance = (item: any): string => {
    if (!currentLocation || !item?.latitude || !item?.longitude) return '';
    const dLat = (item.latitude - currentLocation.latitude) * 111;
    const dLng = (item.longitude - currentLocation.longitude) * 111 * Math.cos(currentLocation.latitude * Math.PI / 180);
    const distKm = Math.sqrt(dLat * dLat + dLng * dLng);
    if (distKm < 1) return `${Math.round(distKm * 1000)} m`;
    return `${distKm.toFixed(1)} km`;
  };

  return (
    <SafeAreaView style={[s.root, { backgroundColor: colors.bg, paddingBottom: isNavigating ? 0 : 80 }]}>
      <LeafletMapView
        region={region}
        currentLocation={currentLocation}
        routeCoords={routeCoords}
        markers={markers}
        onMarkerPress={(marker) => {
          Keyboard.dismiss();
          setShowSuggestions(false);
          setIsFabOpen(false);
          setSelectedCard(marker);
        }}
        onLongPress={handleLongPress}
        onRegionChangeComplete={(newRegion) => setRegion(newRegion)}
        isNavigating={isNavigating}
        heading={heading}
        zoomTrigger={zoomTrigger}
        zoomMode={zoomMode}
        centerTrigger={centerTrigger}
      />

      {mapLoading && !isNavigating && (
        <View style={s.mapLoadingPill}>
          <ActivityIndicator size="small" color="#38bdf8" />
          <Text style={s.mapLoadingText}>Updating live map markers...</Text>
        </View>
      )}

      {/* Organic Maps Active Turn-by-Turn Navigation Screen (Image 1 & 2 Match) */}
      {isNavigating && (
        <>
          {/* Top Left Organic Turn Card + Top Street Header */}
          <SafeAreaView style={s.organicNavTopOverlay}>
            <View style={s.organicNavHeaderRow}>
              {/* Organic Maps Iconic Sky-Blue Turn Box */}
              <View style={s.organicTurnCard}>
                <MaterialIcons 
                  name={getManeuverIcon(routeSteps[currentStepIndex]?.instruction, routeSteps[currentStepIndex]?.modifier)} 
                  size={42} 
                  color="#090d16" 
                />
                <Text style={s.organicTurnDistText}>
                  {formatStepDistance(routeSteps[currentStepIndex]?.distance)}
                </Text>
              </View>

              {/* Top Street Name Banner Header */}
              <View style={s.organicStreetBanner}>
                <Text style={s.organicStreetText} numberOfLines={1}>
                  {routeSteps[currentStepIndex]?.name || selectedDestination?.name || 'Jawaharlal Nehru Stadium Marg'}
                </Text>
              </View>
            </View>

            {/* Steps Drawer Toggle */}
            <TouchableOpacity 
              style={s.organicStepsToggle}
              onPress={() => setShowStepsDrawer(!showStepsDrawer)}
            >
              <MaterialIcons name={showStepsDrawer ? "keyboard-arrow-up" : "format-list-bulleted"} size={22} color="#ffffff" />
            </TouchableOpacity>

            {/* Turn-by-Turn Drawer */}
            {showStepsDrawer && routeSteps.length > 0 && (
              <View style={s.organicStepsDrawer}>
                <ScrollView style={{ maxHeight: 200 }} keyboardShouldPersistTaps="handled">
                  {routeSteps.map((step, idx) => (
                    <TouchableOpacity 
                      key={`step-${idx}`} 
                      style={[s.organicStepItem, idx === currentStepIndex && s.organicStepItemActive]}
                      onPress={() => setCurrentStepIndex(idx)}
                    >
                      <MaterialIcons name={getManeuverIcon(step.instruction, step.modifier)} size={20} color={idx === currentStepIndex ? '#38bdf8' : '#94a3b8'} />
                      <View style={{ flex: 1, marginLeft: 12 }}>
                        <Text style={[s.organicStepText, idx === currentStepIndex && { color: '#ffffff', fontWeight: 'bold' }]}>
                          {formatStepInstruction(step)}
                        </Text>
                        <Text style={s.organicStepSub}>{formatStepDistance(step.distance)}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}
          </SafeAreaView>

          {/* Organic Maps Dashboard Bottom Bar (Image 1 & 2 Match) */}
          <View style={s.organicNavBottomBar}>
            {/* Speed, ETA, and Distance Metrics Bar */}
            <View style={s.organicMetricsRow}>
              {/* Column 1: Live Speed */}
              <View style={s.organicMetricCol}>
                <Text style={s.organicMetricVal}>{speed}</Text>
                <Text style={s.organicMetricUnit}>km/h</Text>
              </View>

              {/* Column 2: ETA Duration & Clock Time */}
              <View style={[s.organicMetricCol, s.organicMetricCenter]}>
                <Text style={s.organicEtaVal}>{routeInfo?.duration || '17 min'}</Text>
                <Text style={s.organicClockText}>{routeInfo?.arrivalTime || '11:10 AM'}</Text>
              </View>

              {/* Column 3: Distance Remaining */}
              <View style={s.organicMetricCol}>
                <Text style={s.organicMetricVal}>{routeInfo?.distance?.replace(' km', '') || '12'}</Text>
                <Text style={s.organicMetricUnit}>km</Text>
              </View>
            </View>

            {/* Bottom Actions Row */}
            <View style={s.organicNavControlRow}>
              <TouchableOpacity
                style={s.organicNavIconBtn}
                onPress={handleCenterLocation}
              >
                <MaterialIcons name="my-location" size={22} color="#38bdf8" />
              </TouchableOpacity>

              <TouchableOpacity
                style={s.organicNavIconBtn}
                onPress={() => {
                  const newMuted = !isVoiceMuted;
                  setIsVoiceMuted(newMuted);
                  if (newMuted) {
                    stopSpeech();
                    showInfo('Voice guidance muted');
                  } else {
                    showSuccess('Voice guidance enabled');
                    speakInstruction(formatStepInstruction(routeSteps[currentStepIndex]));
                  }
                }}
              >
                <MaterialIcons name={isVoiceMuted ? "volume-off" : "volume-up"} size={22} color={isVoiceMuted ? "#ef4444" : "#38bdf8"} />
              </TouchableOpacity>

              <TouchableOpacity
                style={s.organicNavIconBtn}
                onPress={() => {
                  if (selectedDestination) {
                    startExternalNavigation(selectedDestination.latitude, selectedDestination.longitude, selectedDestination.name, routeProfile);
                  }
                }}
              >
                <MaterialIcons name="open-in-new" size={22} color="#ffffff" />
              </TouchableOpacity>

              <TouchableOpacity
                style={s.organicStopBtn}
                onPress={() => {
                  setIsNavigating(false);
                  setShowRouteSheet(false);
                  setRouteCoords([]);
                  setRouteSteps([]);
                  setSelectedDestination(null);
                }}
              >
                <MaterialIcons name="close" size={20} color="#ffffff" />
                <Text style={s.organicStopBtnText}>END</Text>
              </TouchableOpacity>
            </View>
          </View>
        </>
      )}

      {/* Top Search & Filter Bar (Hidden when actively navigating) */}
      {!isNavigating && (
        <SafeAreaView style={s.topOverlay}>
          <GhostModeBanner />
          {/* Search Bar */}
          <View style={s.searchWrapper}>
            <View style={[s.searchContainer, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
              <MaterialIcons name="search" size={20} color={colors.textMuted} />
              <TextInput 
                accessibilityLabel="Search map"
                style={[s.searchInput, { color: colors.textPrimary }]}
                placeholder="Search places..."
                placeholderTextColor={colors.textMuted}
                value={searchQuery}
                onChangeText={onSearchTextChange}
                onSubmitEditing={handleSearch}
                onFocus={() => setShowSuggestions(true)}
              />
              {selectedDestination && (
                <TouchableOpacity onPress={() => handleNavigate()} style={{ padding: 4 }}>
                  <MaterialIcons name="directions" size={24} color="#38bdf8" />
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
                accessibilityRole="tab"
                accessibilityState={{ selected: activeLayer === f.label }}
                accessibilityLabel={`${f.label} map filter`}
                style={[s.layerChip, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }, activeLayer === f.label && { backgroundColor: f.activeBg || '#0284c7' }]}
              >
                <MaterialIcons name={f.icon as any} size={14} color={activeLayer === f.label ? '#ffffff' : f.color} />
                <Text style={[s.layerChipText, { color: colors.textSecondary }, activeLayer === f.label && { color: '#ffffff', fontWeight: 'bold' }]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </SafeAreaView>
      )}

      {/* Loading Indicator */}
      {loading && (
        <View style={s.loadingBox}>
          <ActivityIndicator color="#38bdf8" />
        </View>
      )}

      {/* P4.06 Horizon Summary & Nearby Counts */}
      {!isNavigating && (markers.length > 0 || mapLoading) && (
        <View style={s.nearbyBadge} accessibilityRole="summary" accessibilityLabel={`${markers.length} nearby map entities`}>
          <MaterialIcons name="people" size={14} color="#38bdf8" />
          <Text style={s.nearbyBadgeText}>
            {mapLoading ? 'Syncing…' : `${markers.length} nearby`}
            {discoveryResults.length > 0 ? ` · ${discoveryResults.length} matches` : ''}
          </Text>
        </View>
      )}

      {/* Live Activity Feed */}
      {activityFeed.length > 0 && !isNavigating && (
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

      {/* Dark Frosted Glass Overlay when FAB Menu is Expanded */}
      {!isNavigating && isFabOpen && (
        <TouchableOpacity 
          activeOpacity={1} 
          style={s.fabBackdropOverlay}
          onPress={() => setIsFabOpen(false)}
        />
      )}

      {/* Explicit Zoom In (+) & Zoom Out (-) Map Controls */}
      {!isNavigating && !showRouteSheet && (
        <View style={s.zoomControlGroup}>
          <TouchableOpacity style={s.zoomBtn} onPress={handleZoomIn}>
            <MaterialIcons name="add" size={22} color="#38bdf8" />
          </TouchableOpacity>
          <View style={s.zoomDivider} />
          <TouchableOpacity style={s.zoomBtn} onPress={handleZoomOut}>
            <MaterialIcons name="remove" size={22} color="#38bdf8" />
          </TouchableOpacity>
        </View>
      )}

      {/* Current Location FAB (Hidden when navigating, route planning, or when FAB menu is expanded to prevent overlapping) */}
      {!isNavigating && !showRouteSheet && !selectedCard && !isFabOpen && (
        <TouchableOpacity 
          style={[s.fab, { bottom: 160, backgroundColor: '#0f172a', zIndex: 30 }]}
          onPress={handleCenterLocation}
        >
          <MaterialIcons name="my-location" size={24} color="#38bdf8" />
        </TouchableOpacity>
      )}

      {/* Map Services Speed Dial Menu (With Labels & Frosted Glass Backing) */}
      {!isNavigating && !showRouteSheet && !selectedCard && isFabOpen && (
        <View style={s.speedDialContainer} pointerEvents="box-none">
          <TouchableOpacity 
            style={[s.speedDialRow, { bottom: 388 }]}
            onPress={() => { setIsFabOpen(false); router.push('/(tabs)/location/business' as any); }}
          >
            <View style={s.speedDialLabel}>
              <Text style={s.speedDialLabelText}>Businesses & Shops</Text>
            </View>
            <View style={[s.fabItemBox, { backgroundColor: '#f59e0b' }]}>
              <MaterialIcons name="storefront" size={22} color="#fff" />
            </View>
          </TouchableOpacity>

          <TouchableOpacity 
            style={[s.speedDialRow, { bottom: 328 }]}
            onPress={() => { setIsFabOpen(false); router.push('/(tabs)/location/dating' as any); }}
          >
            <View style={s.speedDialLabel}>
              <Text style={s.speedDialLabelText}>Dating Matches</Text>
            </View>
            <View style={[s.fabItemBox, { backgroundColor: '#ec4899' }]}>
              <MaterialIcons name="favorite" size={22} color="#fff" />
            </View>
          </TouchableOpacity>

          <TouchableOpacity 
            style={[s.speedDialRow, { bottom: 268 }]}
            onPress={() => { setIsFabOpen(false); router.push('/(tabs)/location/events' as any); }}
          >
            <View style={s.speedDialLabel}>
              <Text style={s.speedDialLabelText}>Events & Meetups</Text>
            </View>
            <View style={[s.fabItemBox, { backgroundColor: '#22c55e' }]}>
              <MaterialIcons name="event" size={22} color="#fff" />
            </View>
          </TouchableOpacity>

          <TouchableOpacity 
            style={[s.speedDialRow, { bottom: 208 }]}
            onPress={() => { setIsFabOpen(false); router.push('/(tabs)/location/geofences' as any); }}
          >
            <View style={s.speedDialLabel}>
              <Text style={s.speedDialLabelText}>Geofence Zones</Text>
            </View>
            <View style={[s.fabItemBox, { backgroundColor: '#6366f1' }]}>
              <MaterialIcons name="radar" size={22} color="#fff" />
            </View>
          </TouchableOpacity>

          <TouchableOpacity 
            style={[s.speedDialRow, { bottom: 148 }]}
            onPress={() => { setIsFabOpen(false); router.push('/(tabs)/location/privacy' as any); }}
          >
            <View style={s.speedDialLabel}>
              <Text style={s.speedDialLabelText}>Location Privacy</Text>
            </View>
            <View style={[s.fabItemBox, { backgroundColor: '#64748b' }]}>
              <MaterialIcons name="shield" size={22} color="#fff" />
            </View>
          </TouchableOpacity>
        </View>
      )}

      {/* Main Map Services FAB (Hidden when navigating or route planning to avoid UI overlap) */}
      {!isNavigating && !showRouteSheet && !selectedCard && (
        <TouchableOpacity 
          style={[s.fab, { backgroundColor: isFabOpen ? '#0f172a' : '#0284c7', zIndex: 50 }]}
          onPress={() => setIsFabOpen(!isFabOpen)}
        >
          <MaterialIcons name={isFabOpen ? "close" : "add"} size={28} color="#fff" />
        </TouchableOpacity>
      )}

      {/* Organic Maps Place Card Sheet (Image 4 Match) */}
      {!isNavigating && selectedCard && (
        <View style={s.bottomSheet}>
          <View style={s.organicPlaceCard}>
            <TouchableOpacity 
              style={s.locationCardHeader} 
              onPress={() => handleOpenDetails(selectedCard)}
              activeOpacity={0.8}
            >
              <View style={s.locationCardLeft}>
                <View style={[s.locationIconBox, { backgroundColor: getMarkerColor(selectedCard.type) }]}>
                  <Text style={{ fontSize: 18 }}>{getCategoryEmoji(selectedCard)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.locationCardTitle} numberOfLines={1}>{selectedCard.title}</Text>
                  <Text style={s.locationCardSub} numberOfLines={1}>
                    {selectedCard.subtitle || 'Tap to view details'}{formatCardDistance(selectedCard) ? ` • ${formatCardDistance(selectedCard)}` : ''}
                  </Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => setSelectedCard(null)} style={s.dismissBtn}>
                <MaterialIcons name="close" size={16} color="#94a3b8" />
              </TouchableOpacity>
            </TouchableOpacity>

            {/* Plus Code / Details Row */}
            <TouchableOpacity style={s.organicPlusCodeRow} onPress={() => handleOpenDetails(selectedCard)}>
              <MaterialIcons name="grid-on" size={16} color="#64748b" />
              <Text style={s.organicPlusCodeText}>
                {(selectedCard.type === 'event' || selectedCard.raw?.type === 'event' || selectedCard.raw?.startDate) ? 'Live Event' : (selectedCard.category || 'Map Location')}
              </Text>
              <Text style={{ color: '#38bdf8', fontSize: 12, marginLeft: 'auto', fontWeight: '600' }}>
                {(selectedCard.type === 'event' || selectedCard.raw?.type === 'event' || selectedCard.raw?.startDate) ? 'View full event →' : 'Tap for details →'}
              </Text>
            </TouchableOpacity>

            {/* Organic Maps Bottom Actions Bar */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 4 }}>
              <TouchableOpacity 
                style={[s.organicPlaceActionBtn, { backgroundColor: 'rgba(56, 189, 248, 0.15)', borderColor: '#38bdf8' }]}
                onPress={() => handleOpenIrcChat(selectedCard)}
              >
                <MaterialIcons name="forum" size={18} color="#38bdf8" />
                <Text style={[s.organicPlaceActionText, { color: '#38bdf8', fontWeight: 'bold' }]}>IRC CHAT</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={s.organicPlaceActionBtn}
                onPress={() => {
                  setOriginLocation({
                    latitude: selectedCard.latitude,
                    longitude: selectedCard.longitude,
                    name: selectedCard.title || 'Origin Point'
                  });
                  showSuccess(`Set "${selectedCard.title}" as Route Origin`);
                  if (selectedDestination) handleNavigate();
                }}
              >
                <MaterialIcons name="my-location" size={18} color="#38bdf8" />
                <Text style={s.organicPlaceActionText}>ROUTE FROM</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={s.organicPlaceActionBtn}
                onPress={() => toggleSavePlace(selectedCard.id)}
              >
                <MaterialIcons 
                  name={savedPlaces.includes(selectedCard.id) ? "star" : "star-border"} 
                  size={18} 
                  color={savedPlaces.includes(selectedCard.id) ? "#f59e0b" : "#94a3b8"} 
                />
                <Text style={s.organicPlaceActionText}>{savedPlaces.includes(selectedCard.id) ? "SAVED" : "SAVE"}</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={[s.organicPlaceActionBtn, s.organicRouteToBtn]}
                onPress={() => {
                  const dest = {
                    latitude: selectedCard.latitude,
                    longitude: selectedCard.longitude,
                    name: selectedCard.title || 'Destination'
                  };
                  setSelectedCard(null);
                  handleNavigate(dest);
                }}
              >
                <MaterialIcons name="navigation" size={18} color="#ffffff" />
                <Text style={[s.organicPlaceActionText, { color: '#ffffff', fontWeight: 'bold' }]}>ROUTE TO</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      )}

      {/* Rich Item Details Modal with Creator Edit Mode */}
      <Modal visible={showDetailsModal} animationType="slide" transparent onRequestClose={() => setShowDetailsModal(false)}>
        <View style={s.modalOverlay}>
          <TouchableOpacity style={s.modalBackdropTouch} activeOpacity={1} onPress={() => setShowDetailsModal(false)} />
          <View style={s.detailsCardSheet}>
            <View style={s.detailsCardHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                <View style={[s.locationIconBox, { backgroundColor: getMarkerColor(selectedCard?.type) }]}>
                  <Text style={{ fontSize: 18 }}>📍</Text>
                </View>
                <View style={{ flex: 1 }}>
                  {isEditingDetails ? (
                    <TextInput 
                      style={s.editTitleInput} 
                      value={editTitle} 
                      onChangeText={setEditTitle} 
                      placeholder="Title"
                      placeholderTextColor="#64748b"
                    />
                  ) : (
                    <Text style={s.detailsModalTitle}>{selectedCard?.title}</Text>
                  )}
                  <Text style={s.detailsModalSub}>
                    Category: <Text style={{ color: '#38bdf8', fontWeight: 'bold' }}>{(selectedCard?.type || 'place').toUpperCase()}</Text>
                  </Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => setShowDetailsModal(false)} style={s.dismissBtn}>
                <MaterialIcons name="close" size={20} color="#94a3b8" />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={s.detailsBodyScroll} showsVerticalScrollIndicator={false}>
              {/* Metadata Grid */}
              <View style={s.metadataGrid}>
                <View style={s.metadataCell}>
                  <MaterialIcons name="grid-on" size={16} color="#38bdf8" />
                  <Text style={s.metadataLabel}>Plus Code</Text>
                  <Text style={s.metadataVal}>7JWVG6C2+6V</Text>
                </View>
                <View style={s.metadataCell}>
                  <MaterialIcons name="explore" size={16} color="#22c55e" />
                  <Text style={s.metadataLabel}>Coordinates</Text>
                  <Text style={s.metadataVal}>{selectedCard?.latitude?.toFixed(4)}, {selectedCard?.longitude?.toFixed(4)}</Text>
                </View>
                <View style={s.metadataCell}>
                  <MaterialIcons name="near-me" size={16} color="#f59e0b" />
                  <Text style={s.metadataLabel}>Distance</Text>
                  <Text style={s.metadataVal}>8.2 km away</Text>
                </View>
              </View>

              {/* Description Section */}
              <View style={s.detailsSectionBox}>
                <Text style={s.detailsSectionHeader}>Description & Service Information</Text>
                {isEditingDetails ? (
                  <TextInput 
                    style={s.editDescInput} 
                    value={editDescription} 
                    onChangeText={setEditDescription} 
                    multiline 
                    placeholder="Enter item description..."
                    placeholderTextColor="#64748b"
                  />
                ) : (
                  <Text style={s.detailsSectionText}>
                    {selectedCard?.subtitle || selectedCard?.description || 'No additional details provided. Contact owner or join IRC channel for live updates.'}
                  </Text>
                )}
              </View>

              {/* Creator Edit Mode Toggle */}
              <TouchableOpacity 
                style={s.creatorEditBtn}
                onPress={() => {
                  if (isEditingDetails) {
                    handleSaveDetails();
                  } else {
                    setIsEditingDetails(true);
                  }
                }}
              >
                <MaterialIcons name={isEditingDetails ? "save" : "edit"} size={18} color="#ffffff" />
                <Text style={s.creatorEditBtnText}>{isEditingDetails ? "SAVE DETAILS" : "EDIT ITEM DETAILS (CREATOR)"}</Text>
              </TouchableOpacity>

              {/* Main Actions inside Details View */}
              <View style={s.detailsActionsRow}>
                <TouchableOpacity 
                  style={s.ircChatPrimaryBtn} 
                  onPress={() => {
                    setShowDetailsModal(false);
                    handleOpenIrcChat(selectedCard);
                  }}
                >
                  <MaterialIcons name="forum" size={20} color="#38bdf8" />
                  <Text style={s.ircChatPrimaryText}>JOIN IRC RELAY CHAT</Text>
                </TouchableOpacity>

                <TouchableOpacity 
                  style={s.detailsRouteBtn}
                  onPress={() => {
                    setShowDetailsModal(false);
                    const dest = {
                      latitude: selectedCard.latitude,
                      longitude: selectedCard.longitude,
                      name: selectedCard.title || 'Destination'
                    };
                    handleNavigate(dest);
                  }}
                >
                  <MaterialIcons name="navigation" size={20} color="#ffffff" />
                  <Text style={s.detailsRouteText}>ROUTE TO</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Glassmorphism Application-Theme IRC Relay Chat Modal */}
      <Modal visible={showIrcChat} animationType="fade" transparent onRequestClose={() => setShowIrcChat(false)}>
        <View style={s.modalOverlay}>
          <TouchableOpacity style={s.modalBackdropTouch} activeOpacity={1} onPress={() => setShowIrcChat(false)} />
          <View style={s.ircModalCard}>
            {/* IRC Terminal Glass Header */}
            <View style={s.ircHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <MaterialIcons name="terminal" size={20} color="#22c55e" />
                <Text style={s.ircChannelTitle}>{ircChannel}</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={s.ircOnlineBadge}>
                  <View style={s.ircOnlineDot} />
                  <Text style={s.ircOnlineText}>12 online</Text>
                </View>
                <TouchableOpacity onPress={() => setShowIrcChat(false)} style={s.dismissBtn}>
                  <MaterialIcons name="close" size={18} color="#94a3b8" />
                </TouchableOpacity>
              </View>
            </View>

            {/* IRC Message Stream */}
            <FlatList 
              data={ircMessages}
              keyExtractor={(item) => item.id}
              contentContainerStyle={s.ircStreamContainer}
              renderItem={({ item }) => (
                <View style={s.ircMessageRow}>
                  <Text style={s.ircTimeStamp}>[{item.time}]</Text>
                  {item.isSystem ? (
                    <Text style={s.ircSystemText}>{item.text}</Text>
                  ) : (
                    <Text style={s.ircUserMessageText}>
                      <Text style={{ color: item.user === 'You' ? '#38bdf8' : '#f59e0b', fontWeight: 'bold' }}>&lt;{item.user}&gt; </Text>
                      {item.text}
                    </Text>
                  )}
                </View>
              )}
            />

            {/* IRC Message Input Bar */}
            <View style={s.ircInputRow}>
              <TextInput 
                style={s.ircInput}
                value={ircInputText}
                onChangeText={setIrcInputText}
                placeholder={`Type message for ${ircChannel}...`}
                placeholderTextColor="#64748b"
                onSubmitEditing={handleSendIrcMessage}
              />
              <TouchableOpacity style={s.ircSendBtn} onPress={handleSendIrcMessage}>
                <MaterialIcons name="send" size={18} color="#ffffff" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Organic Maps Multi-Modal Route Planner Sheet (Image 3 Match) */}
      {!isNavigating && showRouteSheet && routeInfo && selectedDestination && (
        <View style={[s.bottomSheet, { bottom: 120 }]}>
          <View style={s.organicRoutePlannerCard}>
            {/* Transport Mode Icons Row (Car, Walk, Transit, Bike, Direct) */}
            <View style={s.organicTransportRow}>
              {([
                { key: 'driving', icon: 'directions-car' },
                { key: 'walking', icon: 'directions-walk' },
                { key: 'transit', icon: 'directions-transit' },
                { key: 'cycling', icon: 'directions-bike' },
              ] as const).map((mode) => (
                <TouchableOpacity
                  key={mode.key}
                  style={[
                    s.organicTransportChip,
                    routeProfile === (mode.key === 'transit' ? 'driving' : mode.key) && s.organicTransportChipActive
                  ]}
                  onPress={() => {
                    const prof = mode.key === 'transit' ? 'driving' : mode.key;
                    setRouteProfile(prof);
                    handleNavigate();
                  }}
                >
                  <MaterialIcons 
                    name={mode.icon as any} 
                    size={22} 
                    color={routeProfile === (mode.key === 'transit' ? 'driving' : mode.key) ? '#ffffff' : '#64748b'} 
                  />
                </TouchableOpacity>
              ))}
              <TouchableOpacity onPress={() => { setShowRouteSheet(false); setRouteCoords([]); }} style={s.dismissBtn}>
                <MaterialIcons name="close" size={18} color="#94a3b8" />
              </TouchableOpacity>
            </View>

            {/* Route Summary */}
            <View style={s.organicSummaryRow}>
              <Text style={s.organicSummaryDuration}>{routeInfo.duration}</Text>
              <Text style={s.organicSummaryBullet}>•</Text>
              <Text style={s.organicSummaryDistance}>{routeInfo.distance}</Text>
            </View>

            {/* Origin & Destination Inputs */}
            <View style={s.organicInputsBox}>
              <View style={s.organicInputRow}>
                <MaterialIcons name="my-location" size={18} color="#38bdf8" />
                <Text style={s.organicInputText} numberOfLines={1}>
                  {originLocation?.name || 'My Position'}
                </Text>
                {originLocation && (
                  <TouchableOpacity onPress={() => setOriginLocation(null)}>
                    <MaterialIcons name="close" size={14} color="#64748b" />
                  </TouchableOpacity>
                )}
              </View>

              <View style={s.organicInputRowDivider} />

              <View style={s.organicInputRow}>
                <MaterialIcons name="flag" size={18} color="#ef4444" />
                <Text style={s.organicInputText} numberOfLines={1}>
                  {selectedDestination.name}
                </Text>
              </View>
            </View>

            {/* Organic Maps Alternate Routes Selector Pills */}
            {alternateRoutes.length > 1 && (
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                {alternateRoutes.map((rt, idx) => {
                  const durM = rt.duration ? Math.ceil(rt.duration / 60) : 0;
                  const distKm = rt.distance ? (rt.distance / 1000).toFixed(1) : '0';
                  const isSelected = selectedRouteIndex === idx;
                  return (
                    <TouchableOpacity
                      key={`alt-rt-${idx}`}
                      onPress={() => selectAlternateRoute(idx)}
                      style={{
                        flex: 1,
                        paddingVertical: 8,
                        paddingHorizontal: 10,
                        borderRadius: 12,
                        backgroundColor: isSelected ? 'rgba(56, 189, 248, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                        borderWidth: 1,
                        borderColor: isSelected ? '#38bdf8' : 'rgba(255, 255, 255, 0.1)',
                        alignItems: 'center'
                      }}
                    >
                      <Text style={{ color: isSelected ? '#38bdf8' : '#94a3b8', fontSize: 11, fontWeight: 'bold' }}>
                        {idx === 0 ? 'Fastest' : `Alt ${idx}`}
                      </Text>
                      <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '600', marginTop: 2 }}>
                        {durM} min • {distKm} km
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* Prominent Blue START Button (Image 3 Match) */}
            <TouchableOpacity
              style={s.organicStartBtn}
              onPress={() => {
                setShowRouteSheet(false);
                setIsNavigating(true);
                handleCenterLocation();
              }}
            >
              <Text style={s.organicStartBtnText}>START</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const GLASS = {
  backgroundColor: 'rgba(15, 23, 42, 0.9)',
  borderWidth: 1,
  borderColor: 'rgba(255, 255, 255, 0.1)',
};

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b0f19' },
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
    backgroundColor: '#0284c7',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5, shadowRadius: 8, elevation: 8,
  },
  fabBackdropOverlay: {
    position: 'absolute',
    top: 0, bottom: 0, left: 0, right: 0,
    backgroundColor: 'rgba(11, 15, 25, 0.75)',
    zIndex: 40,
  },
  speedDialContainer: {
    position: 'absolute',
    bottom: 0, right: 0, left: 0, top: 0,
    zIndex: 45,
  },
  speedDialRow: {
    position: 'absolute',
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    zIndex: 45,
  },
  speedDialLabel: {
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  speedDialLabelText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
  fabItemBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 8,
  },
  bottomSheet: { position: 'absolute', bottom: 120, left: 0, right: 0, paddingHorizontal: 16, gap: 10 },
  locationCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  locationCardLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  locationIconBox: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  locationCardTitle: { fontSize: 16, fontWeight: 'bold', color: '#ffffff' },
  locationCardSub: { fontSize: 12, color: '#94a3b8', marginTop: 2 },
  dismissBtn: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center', justifyContent: 'center',
  },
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
    borderColor: 'rgba(56, 189, 248, 0.3)',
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
  mapLoadingPill: {
    position: 'absolute',
    top: 110,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
    zIndex: 100,
  },
  mapLoadingText: {
    color: '#e2e8f0',
    fontSize: 12,
    fontWeight: '600',
  },
  /* Organic Maps Navigation UI Styles (Image 1 & 2 Match) */
  organicNavTopOverlay: {
    position: 'absolute',
    top: 16,
    left: 16,
    right: 16,
    zIndex: 100,
  },
  organicNavHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  organicTurnCard: {
    width: 90,
    height: 90,
    borderRadius: 20,
    backgroundColor: '#38bdf8',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 10,
  },
  organicTurnDistText: {
    color: '#090d16',
    fontSize: 15,
    fontWeight: 'bold',
    marginTop: 2,
  },
  organicStreetBanner: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  organicStreetText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: 'bold',
  },
  organicStepsToggle: {
    position: 'absolute',
    right: 0,
    top: 56,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  organicStepsDrawer: {
    marginTop: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    paddingVertical: 6,
  },
  organicStepItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.04)',
  },
  organicStepItemActive: {
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
  },
  organicStepText: {
    color: '#cbd5e1',
    fontSize: 13,
  },
  organicStepSub: {
    color: '#64748b',
    fontSize: 11,
    marginTop: 2,
  },
  organicNavBottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#1e293b',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 16,
    paddingBottom: 28,
    paddingHorizontal: 20,
    zIndex: 100,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 12,
  },
  organicMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  organicMetricCol: {
    alignItems: 'center',
    flex: 1,
  },
  organicMetricCenter: {
    flex: 1.4,
  },
  organicMetricVal: {
    color: '#ffffff',
    fontSize: 26,
    fontWeight: 'bold',
  },
  organicMetricUnit: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  organicEtaVal: {
    color: '#38bdf8',
    fontSize: 24,
    fontWeight: 'bold',
  },
  organicClockText: {
    color: '#94a3b8',
    fontSize: 12,
    marginTop: 2,
  },
  organicNavControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    gap: 12,
  },
  organicNavIconBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  organicStopBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#ef4444',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  organicStopBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: 'bold',
  },
  /* Organic Maps Place Details Sheet Styles (Image 4 Match) */
  organicPlaceCard: {
    ...GLASS,
    borderRadius: 24,
    padding: 16,
    gap: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
  },
  organicPlusCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  organicPlusCodeText: {
    color: '#94a3b8',
    fontSize: 13,
    fontFamily: 'monospace',
  },
  organicPlaceActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  organicPlaceActionBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  organicRouteToBtn: {
    backgroundColor: '#0284c7',
    borderColor: '#0284c7',
  },
  organicPlaceActionText: {
    color: '#cbd5e1',
    fontSize: 10,
    fontWeight: '700',
  },
  /* Organic Maps Multi-Modal Route Planner Styles (Image 3 Match) */
  organicRoutePlannerCard: {
    ...GLASS,
    borderRadius: 28,
    padding: 18,
    gap: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
  },
  organicTransportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  organicTransportChip: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  organicTransportChipActive: {
    backgroundColor: '#0284c7',
  },
  organicSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  organicSummaryDuration: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: 'bold',
  },
  organicSummaryBullet: {
    color: '#64748b',
    fontSize: 16,
  },
  organicSummaryDistance: {
    color: '#94a3b8',
    fontSize: 16,
    fontWeight: '500',
  },
  organicInputsBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 16,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  organicInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  organicInputRowDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    marginLeft: 28,
  },
  organicInputText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
  },
  organicAddStopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  organicAddStopText: {
    color: '#38bdf8',
    fontSize: 13,
    fontWeight: '600',
  },
  organicStartBtn: {
    height: 50,
    borderRadius: 25,
    backgroundColor: '#38bdf8',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    shadowColor: '#38bdf8',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
  },
  organicStartBtnText: {
    color: '#090d16',
    fontSize: 16,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
  zoomControlGroup: {
    position: 'absolute',
    right: 16,
    top: 250,
    zIndex: 35,
    backgroundColor: '#0f172a',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 8,
  },
  zoomBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
  },
  zoomDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  /* Modal Overlay & Details Modal Styles */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(9, 13, 22, 0.85)',
    justifyContent: 'flex-end',
  },
  modalBackdropTouch: {
    position: 'absolute',
    top: 0, bottom: 0, left: 0, right: 0,
  },
  detailsCardSheet: {
    backgroundColor: 'rgba(15, 23, 42, 0.96)',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    maxHeight: '85%',
    ...GLASS,
  },
  detailsCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  detailsModalTitle: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  detailsModalSub: {
    color: '#94a3b8',
    fontSize: 12,
    marginTop: 2,
  },
  detailsBodyScroll: {
    paddingVertical: 16,
    gap: 16,
  },
  metadataGrid: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 16,
    padding: 12,
  },
  metadataCell: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  metadataLabel: {
    color: '#64748b',
    fontSize: 10,
    fontWeight: '600',
  },
  metadataVal: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: 'bold',
  },
  detailsSectionBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 16,
    padding: 14,
    gap: 8,
  },
  detailsSectionHeader: {
    color: '#38bdf8',
    fontSize: 13,
    fontWeight: 'bold',
  },
  detailsSectionText: {
    color: '#cbd5e1',
    fontSize: 13,
    lineHeight: 20,
  },
  editTitleInput: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: 'bold',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  editDescInput: {
    color: '#ffffff',
    fontSize: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 12,
    padding: 10,
    minHeight: 80,
  },
  creatorEditBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  creatorEditBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  detailsActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  ircChatPrimaryBtn: {
    flex: 1,
    height: 48,
    borderRadius: 16,
    backgroundColor: 'rgba(56, 189, 248, 0.2)',
    borderWidth: 1,
    borderColor: '#38bdf8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  ircChatPrimaryText: {
    color: '#38bdf8',
    fontSize: 12,
    fontWeight: 'bold',
  },
  detailsRouteBtn: {
    flex: 1,
    height: 48,
    borderRadius: 16,
    backgroundColor: '#0284c7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  detailsRouteText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  /* Glassmorphism IRC Relay Chat Modal Styles */
  ircModalCard: {
    backgroundColor: 'rgba(11, 15, 25, 0.98)',
    borderRadius: 28,
    margin: 16,
    padding: 16,
    height: 480,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
    shadowColor: '#38bdf8',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 12,
  },
  ircHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  ircChannelTitle: {
    color: '#22c55e',
    fontSize: 15,
    fontWeight: 'bold',
    fontFamily: 'monospace',
  },
  ircOnlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(34, 197, 94, 0.15)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  ircOnlineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#22c55e',
  },
  ircOnlineText: {
    color: '#22c55e',
    fontSize: 11,
    fontWeight: 'bold',
  },
  ircStreamContainer: {
    paddingVertical: 12,
    gap: 8,
  },
  ircMessageRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  ircTimeStamp: {
    color: '#64748b',
    fontSize: 12,
    fontFamily: 'monospace',
  },
  ircSystemText: {
    color: '#22c55e',
    fontSize: 12,
    fontFamily: 'monospace',
  },
  ircUserMessageText: {
    color: '#e2e8f0',
    fontSize: 12,
    fontFamily: 'monospace',
  },
  ircInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  ircInput: {
    flex: 1,
    height: 42,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderRadius: 14,
    paddingHorizontal: 14,
    color: '#ffffff',
    fontSize: 13,
    fontFamily: 'monospace',
  },
  ircSendBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#0284c7',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
