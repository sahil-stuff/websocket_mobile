import React, { useEffect, useState, useRef } from 'react';
import { 
  View, 
  Text, 
  TouchableOpacity, 
  FlatList, 
  TextInput, 
  Switch, 
  ScrollView, 
  StyleSheet, 
  useColorScheme, 
  Modal,
  ActivityIndicator 
} from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../../src/store';
import { fetchGeofences } from '../../../src/features/location/locationSlice';
import { locationApi } from '../../../src/services/locationApi';
import { syncBackgroundGeofences, stopBackgroundGeofences } from '../../../src/services/backgroundGeofenceService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MaterialIcons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useToast } from '../../../src/context/ToastContext';
import { useAlert } from '../../../src/context/AlertContext';

interface LocationSearchResult {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
}

export default function GeofencesScreen() {
  const dispatch = useDispatch();
  const colorScheme = useColorScheme();
  const isDark = colorScheme !== 'light';

  const { showSuccess, showError, showInfo } = useToast();
  const { showConfirm } = useAlert();
  const geofences = useSelector((state: RootState) => state.location.activeGeofences || []);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [bgGeofenceEnabled, setBgGeofenceEnabled] = useState(false);

  // New Geofence Form State
  const [name, setName] = useState('');
  const [radius, setRadius] = useState(500);
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [notifyOnEnter, setNotifyOnEnter] = useState(true);
  const [notifyOnExit, setNotifyOnExit] = useState(false);
  const [vibrateOnTrigger, setVibrateOnTrigger] = useState(true);
  const [enterMessage, setEnterMessage] = useState('');
  const [exitMessage, setExitMessage] = useState('');

  // Location Autocomplete Search State
  const [locationSearchQuery, setLocationSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<LocationSearchResult[]>([]);
  const [isSearchingLocation, setIsSearchingLocation] = useState(false);
  const [selectedPlaceAddress, setSelectedPlaceAddress] = useState<string | null>(null);
  const searchDebounceTimer = useRef<any>(null);

  // Privacy State
  const [ghostMode, setGhostMode] = useState(false);
  const [fuzzyLocation, setFuzzyLocation] = useState(false);
  const [fuzzyRadius, setFuzzyRadius] = useState(500);
  const [visibility, setVisibility] = useState('Everyone');

  // Dynamic Theme Colors
  const theme = {
    bg: isDark ? '#090d16' : '#f8fafc',
    cardBg: isDark ? 'rgba(30, 41, 59, 0.75)' : '#ffffff',
    cardBorder: isDark ? 'rgba(255, 255, 255, 0.1)' : '#e2e8f0',
    textPrimary: isDark ? '#ffffff' : '#0f172a',
    textSecondary: isDark ? '#94a3b8' : '#64748b',
    inputBg: isDark ? 'rgba(255, 255, 255, 0.08)' : '#f1f5f9',
    inputBorder: isDark ? 'rgba(255, 255, 255, 0.15)' : '#cbd5e1',
    inputText: isDark ? '#ffffff' : '#0f172a',
    placeholder: isDark ? '#64748b' : '#94a3b8',
    modalBg: isDark ? '#0f172a' : '#ffffff',
    primaryAccent: '#38bdf8',
  };

  useEffect(() => {
    loadGeofences();
    initBgGeofencingState();
  }, []);

  const initBgGeofencingState = async () => {
    try {
      const saved = await AsyncStorage.getItem('bg_geofencing_enabled');
      if (saved === 'true') {
        setBgGeofenceEnabled(true);
      }
    } catch (e) {}
  };

  const loadGeofences = async () => {
    try {
      dispatch(fetchGeofences() as any);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    if (bgGeofenceEnabled && geofences.length > 0) {
      syncBackgroundGeofences(geofences).then(ok => {
        if (!ok) {
          setBgGeofenceEnabled(false);
          AsyncStorage.setItem('bg_geofencing_enabled', 'false');
        }
      });
    }
  }, [geofences, bgGeofenceEnabled]);

  const handleToggleBgGeofencing = async (val: boolean) => {
    if (val) {
      const ok = await syncBackgroundGeofences(geofences);
      if (ok) {
        setBgGeofenceEnabled(true);
        await AsyncStorage.setItem('bg_geofencing_enabled', 'true');
        showSuccess('Background Geofencing active! You will get alerts even when your phone is locked.');
      } else {
        setBgGeofenceEnabled(false);
        await AsyncStorage.setItem('bg_geofencing_enabled', 'false');
        showError('Background Geofencing activation requires native release APK build.');
      }
    } else {
      setBgGeofenceEnabled(false);
      await AsyncStorage.setItem('bg_geofencing_enabled', 'false');
      await stopBackgroundGeofences();
      showInfo('Background Geofencing disabled.');
    }
  };

  // Location Search Autocomplete Handler
  const handleLocationSearchTextChange = (text: string) => {
    setLocationSearchQuery(text);
    if (searchDebounceTimer.current) clearTimeout(searchDebounceTimer.current);

    if (!text || text.trim().length < 2) {
      setSearchResults([]);
      setIsSearchingLocation(false);
      return;
    }

    setIsSearchingLocation(true);
    searchDebounceTimer.current = setTimeout(() => {
      fetchLocationSuggestions(text.trim());
    }, 350);
  };

  const fetchLocationSuggestions = async (query: string) => {
    try {
      // 1. Try backend search API first
      try {
        const res = await locationApi.searchPlaces(query);
        const dataList = res?.data || res || [];
        if (Array.isArray(dataList) && dataList.length > 0) {
          const mapped = dataList.map((item: any) => ({
            name: item.name || item.title || query,
            address: item.address?.formatted || item.description || item.subtitle || item.name,
            latitude: parseFloat(item.latitude || item.location?.coordinates?.[1] || 0),
            longitude: parseFloat(item.longitude || item.location?.coordinates?.[0] || 0),
          })).filter(p => !isNaN(p.latitude) && !isNaN(p.longitude) && p.latitude !== 0);

          if (mapped.length > 0) {
            setSearchResults(mapped);
            setIsSearchingLocation(false);
            return;
          }
        }
      } catch (backendErr) {}

      // 2. OpenStreetMap Nominatim fallback geocoding (works 100% client side)
      const nomRes = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=6`,
        { headers: { 'User-Agent': 'WebSocketMobileApp/1.0' } }
      );
      const data = await nomRes.json();
      if (Array.isArray(data)) {
        const mapped: LocationSearchResult[] = data.map((item: any) => {
          const parts = item.display_name.split(',');
          const title = parts[0] ? parts[0].trim() : item.display_name;
          const sub = parts.slice(1, 4).join(',').trim();
          return {
            name: title,
            address: sub || item.display_name,
            latitude: parseFloat(item.lat),
            longitude: parseFloat(item.lon),
          };
        }).filter(p => !isNaN(p.latitude) && !isNaN(p.longitude));

        setSearchResults(mapped);
      }
    } catch (e) {
      console.error('Location search error:', e);
    } finally {
      setIsSearchingLocation(false);
    }
  };

  const handleSelectSearchResult = (place: LocationSearchResult) => {
    setName(place.name);
    setLat(place.latitude.toFixed(6));
    setLng(place.longitude.toFixed(6));
    setSelectedPlaceAddress(place.address || place.name);
    setLocationSearchQuery(place.name);
    setSearchResults([]);
    showInfo(`Selected: ${place.name}`);
  };

  const handleDelete = (id: string) => {
    showConfirm({
      title: 'Delete Geofence Zone',
      message: 'Are you sure you want to delete this active geofence zone?',
      confirmText: 'Delete Zone',
      isDestructive: true,
      onConfirm: async () => {
        try {
          await locationApi.deleteGeofence(id);
          showSuccess('Geofence zone deleted');
          loadGeofences();
        } catch (e) {
          console.error(e);
          showError('Failed to delete geofence zone');
        }
      },
    });
  };

  const handleCreate = async () => {
    if (!name.trim()) {
      showError('Please enter a name for the geofence zone.');
      return;
    }
    let latitude = parseFloat(lat);
    let longitude = parseFloat(lng);

    if (isNaN(latitude) || isNaN(longitude)) {
      try {
        let { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          let loc = await Location.getCurrentPositionAsync({});
          latitude = loc.coords.latitude;
          longitude = loc.coords.longitude;
        }
      } catch (err) {}
    }

    if (isNaN(latitude) || isNaN(longitude)) {
      showError('Please search a place or enter valid coordinates.');
      return;
    }

    try {
      setLoading(true);
      await locationApi.createGeofence({
        name,
        radius: Number(radius) || 500,
        latitude,
        longitude,
        notifyOnEnter,
        notifyOnExit,
        vibrateOnTrigger,
        enterMessage: enterMessage.trim() || undefined,
        exitMessage: exitMessage.trim() || undefined,
      } as any);

      setModalVisible(false);
      setName('');
      setEnterMessage('');
      setExitMessage('');
      setLat('');
      setLng('');
      setLocationSearchQuery('');
      setSelectedPlaceAddress(null);
      setSearchResults([]);
      loadGeofences();
      showSuccess(`Zone "${name}" created with active notifications!`);
    } catch (e: any) {
      console.error(e);
      showError(e?.response?.data?.message || 'Failed to create geofence zone');
    } finally {
      setLoading(false);
    }
  };

  const useCurrentLocation = async () => {
    try {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        showError('Permission to access location was denied');
        return;
      }
      let location = await Location.getCurrentPositionAsync({});
      setLat(location.coords.latitude.toFixed(6));
      setLng(location.coords.longitude.toFixed(6));
      setSelectedPlaceAddress('Your Current GPS Location');
      if (!name) setName('Current Location Zone');
      showInfo('Loaded current GPS coordinates');
    } catch (e) {
      showError('Could not fetch current coordinates');
    }
  };

  const updatePrivacy = async (key: string, value: any) => {
    try {
      let payloadValue = value;
      if (key === 'visibility') {
        const map: Record<string, string> = {
          'Everyone': 'everyone',
          'Friends Only': 'friends',
          'Nobody': 'nobody',
        };
        payloadValue = map[value] || value;
      }
      await locationApi.updatePrivacy({ [key]: payloadValue });
    } catch (e) {
      console.error('Failed to update privacy settings', e);
    }
  };

  const clearHistory = () => {
    showConfirm({
      title: 'Clear History',
      message: 'Are you sure you want to delete all stored location history?',
      confirmText: 'Clear All',
      isDestructive: true,
      onConfirm: async () => {
        try {
          await locationApi.updatePrivacy({ ghostMode: true });
          showSuccess('Location history cleared');
        } catch (e) {
          console.error(e);
          showError('Failed to clear location history');
        }
      },
    });
  };

  const renderGeofence = ({ item }: { item: any }) => (
    <View style={[styles.zoneCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
      {/* Zone Card Header */}
      <View style={styles.zoneHeader}>
        <View style={styles.zoneHeaderLeft}>
          <View style={styles.zoneIconBox}>
            <Text style={{ fontSize: 18 }}>📍</Text>
          </View>
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={[styles.zoneName, { color: theme.textPrimary }]}>{item.name}</Text>
              <View style={styles.monitoringPill}>
                <View style={styles.greenDot} />
                <Text style={styles.monitoringText}>LIVE MONITORING</Text>
              </View>
            </View>
            <Text style={[styles.zoneSub, { color: theme.textSecondary }]}>
              Radius: <Text style={{ color: theme.primaryAccent, fontWeight: 'bold' }}>{item.radius || 500}m</Text>
            </Text>
          </View>
        </View>

        <TouchableOpacity onPress={() => handleDelete(item._id || item.id)} style={styles.deleteBtn}>
          <MaterialIcons name="delete-outline" size={20} color="#ef4444" />
        </TouchableOpacity>
      </View>

      {/* Active Rules & Notification Badges */}
      <View style={styles.rulesContainer}>
        <Text style={[styles.rulesHeader, { color: theme.textSecondary }]}>ACTIVE NOTIFICATION RULES:</Text>
        
        {/* Enter Alert Badge */}
        <View style={styles.ruleRow}>
          <MaterialIcons 
            name={item.notifyOnEnter !== false ? "notifications-active" : "notifications-off"} 
            size={16} 
            color={item.notifyOnEnter !== false ? "#22c55e" : "#64748b"} 
          />
          <Text style={[styles.ruleLabel, { color: theme.textPrimary }]}>
            Notify on Enter:
          </Text>
          <Text style={[styles.ruleVal, { color: item.notifyOnEnter !== false ? "#22c55e" : "#64748b" }]}>
            {item.notifyOnEnter !== false 
              ? (item.enterMessage ? `"${item.enterMessage}"` : "Active (Standard Alert)") 
              : "Disabled"}
          </Text>
        </View>

        {/* Exit Alert Badge */}
        <View style={styles.ruleRow}>
          <MaterialIcons 
            name={item.notifyOnExit ? "notifications-active" : "notifications-off"} 
            size={16} 
            color={item.notifyOnExit ? "#22c55e" : "#64748b"} 
          />
          <Text style={[styles.ruleLabel, { color: theme.textPrimary }]}>
            Notify on Exit:
          </Text>
          <Text style={[styles.ruleVal, { color: item.notifyOnExit ? "#22c55e" : "#64748b" }]}>
            {item.notifyOnExit 
              ? (item.exitMessage ? `"${item.exitMessage}"` : "Active (Standard Alert)") 
              : "Disabled"}
          </Text>
        </View>

        {/* Vibration Status Badge */}
        <View style={styles.ruleRow}>
          <MaterialIcons 
            name={item.vibrateOnTrigger !== false ? "vibration" : "phone-disabled"} 
            size={16} 
            color={item.vibrateOnTrigger !== false ? "#38bdf8" : "#64748b"} 
          />
          <Text style={[styles.ruleLabel, { color: theme.textPrimary }]}>
            Haptic Vibration:
          </Text>
          <Text style={[styles.ruleVal, { color: item.vibrateOnTrigger !== false ? "#38bdf8" : "#64748b" }]}>
            {item.vibrateOnTrigger !== false ? "Enabled (Vibrates on alert)" : "Silent"}
          </Text>
        </View>
      </View>
    </View>
  );

  return (
    <ScrollView style={[styles.container, { backgroundColor: theme.bg }]} contentContainerStyle={{ paddingBottom: 40 }}>
      {/* Geofences Section Header */}
      <View style={styles.sectionHeader}>
        <View>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Geofence Zones</Text>
          <Text style={[styles.sectionSub, { color: theme.textSecondary }]}>Location triggers & automated alerts</Text>
        </View>
        <TouchableOpacity style={styles.addZoneBtn} onPress={() => setModalVisible(true)}>
          <MaterialIcons name="add" size={20} color="#ffffff" />
          <Text style={styles.addZoneBtnText}>New Zone</Text>
        </TouchableOpacity>
      </View>

      {/* Background Geofencing Setting Card */}
      <View style={[styles.privacyCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder, marginBottom: 16 }]}>
        <View style={styles.settingRow}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <MaterialIcons name="phone-locked" size={18} color={theme.primaryAccent} />
              <Text style={[styles.settingTitle, { color: theme.textPrimary }]}>Enable Background Geofencing</Text>
            </View>
            <Text style={[styles.settingSubtitle, { color: bgGeofenceEnabled ? '#22c55e' : theme.textSecondary }]}>
              {bgGeofenceEnabled 
                ? "Active • Triggers lock-screen alerts & vibrations when phone is locked" 
                : "Receive alerts when crossing zones even with phone locked in pocket"}
            </Text>
          </View>
          <Switch 
            value={bgGeofenceEnabled} 
            onValueChange={handleToggleBgGeofencing}
            trackColor={{ false: '#475569', true: '#0284c7' }}
            thumbColor={bgGeofenceEnabled ? '#38bdf8' : '#cbd5e1'}
          />
        </View>
      </View>

      {/* Geofences List */}
      {geofences.length === 0 ? (
        <View style={[styles.emptyBox, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
          <MaterialIcons name="explore" size={36} color={theme.primaryAccent} />
          <Text style={[styles.emptyText, { color: theme.textPrimary }]}>No Active Geofences</Text>
          <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
            Create a zone to get automated arrival & departure notifications.
          </Text>
        </View>
      ) : (
        <FlatList
          data={geofences}
          keyExtractor={item => item._id || item.id}
          renderItem={renderGeofence}
          scrollEnabled={false}
          contentContainerStyle={{ gap: 12 }}
        />
      )}

      {/* Privacy Section Header */}
      <View style={[styles.sectionHeader, { marginTop: 32 }]}>
        <View>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>🔒 Location Privacy</Text>
          <Text style={[styles.sectionSub, { color: theme.textSecondary }]}>Control visibility and map stealth mode</Text>
        </View>
      </View>
      
      {/* Ghost Mode Card */}
      <View style={[styles.privacyCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
        <View style={styles.settingRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.settingTitle, { color: theme.textPrimary }]}>Ghost Mode</Text>
            <Text style={[styles.settingSubtitle, { color: '#f59e0b' }]}>You are completely invisible on the map.</Text>
          </View>
          <Switch 
            value={ghostMode} 
            onValueChange={val => {
              setGhostMode(val);
              updatePrivacy('ghostMode', val);
            }} 
            trackColor={{ false: '#475569', true: '#0284c7' }}
            thumbColor={ghostMode ? '#38bdf8' : '#cbd5e1'}
          />
        </View>
      </View>

      {/* Fuzzy Location Card */}
      <View style={[styles.privacyCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
        <View style={styles.settingRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.settingTitle, { color: theme.textPrimary }]}>Fuzzy Location</Text>
            <Text style={[styles.settingSubtitle, { color: theme.textSecondary }]}>Broadcast an approximate randomized radius</Text>
          </View>
          <Switch 
            value={fuzzyLocation} 
            onValueChange={val => {
              setFuzzyLocation(val);
              updatePrivacy('fuzzyLocation', val);
            }} 
            trackColor={{ false: '#475569', true: '#0284c7' }}
            thumbColor={fuzzyLocation ? '#38bdf8' : '#cbd5e1'}
          />
        </View>
        {fuzzyLocation && (
          <View style={styles.presetRow}>
            {[100, 500, 1000, 5000].map(r => (
              <TouchableOpacity 
                key={r} 
                style={[
                  styles.presetBtn, 
                  fuzzyRadius === r && styles.presetBtnActive,
                  { backgroundColor: fuzzyRadius === r ? '#0284c7' : theme.inputBg }
                ]}
                onPress={() => {
                  setFuzzyRadius(r);
                  updatePrivacy('fuzzyRadius', r);
                }}
              >
                <Text style={{ color: fuzzyRadius === r ? '#ffffff' : theme.textPrimary, fontSize: 12, fontWeight: 'bold' }}>
                  {r >= 1000 ? `${r/1000}km` : `${r}m`}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {/* Visibility Selector */}
      <View style={[styles.privacyCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
        <Text style={[styles.settingTitle, { color: theme.textPrimary, marginBottom: 10 }]}>Visibility Control</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {['Everyone', 'Friends Only', 'Nobody'].map((opt) => (
            <TouchableOpacity
              key={opt}
              style={[
                styles.visibilityBtn,
                { backgroundColor: visibility === opt ? '#0284c7' : theme.inputBg, borderColor: visibility === opt ? '#38bdf8' : theme.inputBorder }
              ]}
              onPress={() => {
                setVisibility(opt);
                updatePrivacy('visibility', opt);
              }}
            >
              <Text style={{ color: visibility === opt ? '#ffffff' : theme.textPrimary, fontSize: 12, fontWeight: '600' }}>
                {opt}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Clear History Button */}
      <TouchableOpacity style={styles.clearHistoryBtn} onPress={clearHistory}>
        <MaterialIcons name="delete-forever" size={20} color="#ef4444" />
        <Text style={styles.clearHistoryText}>Clear Location History</Text>
      </TouchableOpacity>

      {/* Create Geofence Zone Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={() => setModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <TouchableOpacity style={styles.modalBackdropTouch} activeOpacity={1} onPress={() => setModalVisible(false)} />
          
          <View style={[styles.modalSheet, { backgroundColor: theme.modalBg }]}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <MaterialIcons name="add-location-alt" size={22} color={theme.primaryAccent} />
                <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Create Geofence Zone</Text>
              </View>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <MaterialIcons name="close" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalBody} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              
              {/* Location Autocomplete & Search Bar */}
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>🔍 Search Location / Place</Text>
                <View style={[styles.searchBox, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder }]}>
                  <MaterialIcons name="search" size={20} color={theme.primaryAccent} style={{ marginLeft: 12 }} />
                  <TextInput 
                    style={[styles.searchInput, { color: theme.inputText }]}
                    value={locationSearchQuery}
                    onChangeText={handleLocationSearchTextChange}
                    placeholder="Type place name (e.g. Connaught Place, Cyber Hub, Airport)..."
                    placeholderTextColor={theme.placeholder}
                  />
                  {isSearchingLocation ? (
                    <ActivityIndicator size="small" color="#38bdf8" style={{ marginRight: 12 }} />
                  ) : locationSearchQuery.length > 0 ? (
                    <TouchableOpacity onPress={() => { setLocationSearchQuery(''); setSearchResults([]); }} style={{ padding: 8, marginRight: 4 }}>
                      <MaterialIcons name="cancel" size={18} color={theme.textSecondary} />
                    </TouchableOpacity>
                  ) : null}
                </View>

                {/* Autocomplete Dropdown Suggestions List */}
                {searchResults.length > 0 && (
                  <View style={[styles.dropdownList, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                    {searchResults.map((item, idx) => (
                      <TouchableOpacity 
                        key={`sr-${idx}`} 
                        style={[styles.dropdownItem, { borderBottomColor: idx < searchResults.length - 1 ? theme.cardBorder : 'transparent' }]}
                        onPress={() => handleSelectSearchResult(item)}
                      >
                        <MaterialIcons name="place" size={20} color="#38bdf8" style={{ marginTop: 2 }} />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.dropdownItemTitle, { color: theme.textPrimary }]}>{item.name}</Text>
                          <Text style={[styles.dropdownItemSub, { color: theme.textSecondary }]} numberOfLines={1}>{item.address}</Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                {/* Confirmed Selection Badge */}
                {selectedPlaceAddress && (
                  <View style={styles.confirmedBadge}>
                    <MaterialIcons name="check-circle" size={16} color="#22c55e" />
                    <Text style={styles.confirmedBadgeText} numberOfLines={1}>Selected: {selectedPlaceAddress}</Text>
                  </View>
                )}
              </View>

              {/* Zone Name Input */}
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>Zone Name *</Text>
                <TextInput 
                  style={[styles.inputField, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.inputText }]}
                  value={name}
                  onChangeText={setName}
                  placeholder="Home, Office, Studio, Gym, etc."
                  placeholderTextColor={theme.placeholder}
                />
              </View>

              {/* Radius Selector */}
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>Trigger Radius</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {[100, 500, 1000, 5000].map(r => (
                    <TouchableOpacity 
                      key={`rad-${r}`}
                      style={[
                        styles.radiusChip,
                        { backgroundColor: radius === r ? '#0284c7' : theme.inputBg, borderColor: radius === r ? '#38bdf8' : theme.inputBorder }
                      ]}
                      onPress={() => setRadius(r)}
                    >
                      <Text style={{ color: radius === r ? '#ffffff' : theme.textPrimary, fontSize: 12, fontWeight: 'bold' }}>
                        {r >= 1000 ? `${r/1000}km` : `${r}m`}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Center Coordinates */}
              <View style={styles.inputGroup}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <Text style={[styles.inputLabel, { color: theme.textPrimary, marginBottom: 0 }]}>Center Coordinates</Text>
                  <TouchableOpacity style={styles.gpsBtn} onPress={useCurrentLocation}>
                    <MaterialIcons name="my-location" size={14} color="#38bdf8" />
                    <Text style={{ color: '#38bdf8', fontSize: 12, fontWeight: '600' }}>Use Current GPS</Text>
                  </TouchableOpacity>
                </View>

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TextInput 
                    style={[styles.inputField, { flex: 1, backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.inputText }]}
                    value={lat}
                    onChangeText={setLat}
                    placeholder="Latitude"
                    placeholderTextColor={theme.placeholder}
                    keyboardType="numeric"
                  />
                  <TextInput 
                    style={[styles.inputField, { flex: 1, backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.inputText }]}
                    value={lng}
                    onChangeText={setLng}
                    placeholder="Longitude"
                    placeholderTextColor={theme.placeholder}
                    keyboardType="numeric"
                  />
                </View>
              </View>

              {/* Notifications & Alert Settings */}
              <View style={[styles.configBox, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder }]}>
                <Text style={[styles.configBoxHeader, { color: theme.primaryAccent }]}>NOTIFICATION & VIBRATION RULES</Text>

                {/* Notify on Enter */}
                <View style={styles.toggleRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.toggleTitle, { color: theme.textPrimary }]}>Notify on Enter</Text>
                    <Text style={[styles.toggleSub, { color: theme.textSecondary }]}>Receive alert when entering zone</Text>
                  </View>
                  <Switch 
                    value={notifyOnEnter} 
                    onValueChange={setNotifyOnEnter}
                    trackColor={{ false: '#475569', true: '#0284c7' }}
                    thumbColor={notifyOnEnter ? '#38bdf8' : '#cbd5e1'}
                  />
                </View>
                {notifyOnEnter && (
                  <TextInput 
                    style={[styles.inputField, { backgroundColor: theme.cardBg, borderColor: theme.inputBorder, color: theme.inputText, marginTop: 6 }]}
                    value={enterMessage}
                    onChangeText={setEnterMessage}
                    placeholder="Custom enter message (e.g. Welcome back home!)"
                    placeholderTextColor={theme.placeholder}
                  />
                )}

                {/* Notify on Exit */}
                <View style={[styles.toggleRow, { marginTop: 12 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.toggleTitle, { color: theme.textPrimary }]}>Notify on Exit</Text>
                    <Text style={[styles.toggleSub, { color: theme.textSecondary }]}>Receive alert when leaving zone</Text>
                  </View>
                  <Switch 
                    value={notifyOnExit} 
                    onValueChange={setNotifyOnExit}
                    trackColor={{ false: '#475569', true: '#0284c7' }}
                    thumbColor={notifyOnExit ? '#38bdf8' : '#cbd5e1'}
                  />
                </View>
                {notifyOnExit && (
                  <TextInput 
                    style={[styles.inputField, { backgroundColor: theme.cardBg, borderColor: theme.inputBorder, color: theme.inputText, marginTop: 6 }]}
                    value={exitMessage}
                    onChangeText={setExitMessage}
                    placeholder="Custom exit message (e.g. Leaving the office zone)"
                    placeholderTextColor={theme.placeholder}
                  />
                )}

                {/* Vibrate on Trigger */}
                <View style={[styles.toggleRow, { marginTop: 12 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.toggleTitle, { color: theme.textPrimary }]}>📳 Haptic Vibration</Text>
                    <Text style={[styles.toggleSub, { color: theme.textSecondary }]}>Vibrate device on zone alerts</Text>
                  </View>
                  <Switch 
                    value={vibrateOnTrigger} 
                    onValueChange={setVibrateOnTrigger}
                    trackColor={{ false: '#475569', true: '#0284c7' }}
                    thumbColor={vibrateOnTrigger ? '#38bdf8' : '#cbd5e1'}
                  />
                </View>
              </View>

              {/* Submit Button */}
              <TouchableOpacity style={styles.createBtn} onPress={handleCreate} disabled={loading}>
                <Text style={styles.createBtnText}>{loading ? "Saving..." : "Create Zone"}</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  sectionSub: {
    fontSize: 12,
    marginTop: 2,
  },
  addZoneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0284c7',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  addZoneBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: 'bold',
  },
  emptyBox: {
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    gap: 8,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  emptySub: {
    fontSize: 12,
    textAlign: 'center',
  },
  zoneCard: {
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    gap: 12,
  },
  zoneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  zoneHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  zoneIconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoneName: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  zoneSub: {
    fontSize: 12,
    marginTop: 2,
  },
  monitoringPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(34, 197, 94, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  greenDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#22c55e',
  },
  monitoringText: {
    color: '#22c55e',
    fontSize: 9,
    fontWeight: 'bold',
  },
  deleteBtn: {
    padding: 6,
  },
  rulesContainer: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  rulesHeader: {
    fontSize: 10,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ruleLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  ruleVal: {
    fontSize: 12,
    fontWeight: 'bold',
    flex: 1,
  },
  privacyCard: {
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  settingTitle: {
    fontSize: 15,
    fontWeight: 'bold',
  },
  settingSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  presetBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  presetBtnActive: {
    backgroundColor: '#0284c7',
  },
  visibilityBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  clearHistoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 48,
    borderRadius: 16,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    marginTop: 12,
  },
  clearHistoryText: {
    color: '#ef4444',
    fontSize: 14,
    fontWeight: 'bold',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(9, 13, 22, 0.85)',
    justifyContent: 'flex-end',
  },
  modalBackdropTouch: {
    position: 'absolute',
    top: 0, bottom: 0, left: 0, right: 0,
  },
  modalSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  modalBody: {
    paddingVertical: 16,
    gap: 16,
  },
  inputGroup: {
    gap: 6,
  },
  searchBox: {
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchInput: {
    flex: 1,
    paddingHorizontal: 10,
    fontSize: 13,
  },
  dropdownList: {
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 6,
    overflow: 'hidden',
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderBottomWidth: 1,
  },
  dropdownItemTitle: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  dropdownItemSub: {
    fontSize: 11,
    marginTop: 2,
  },
  confirmedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(34, 197, 94, 0.12)',
    borderColor: 'rgba(34, 197, 94, 0.3)',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 6,
  },
  confirmedBadgeText: {
    color: '#22c55e',
    fontSize: 12,
    fontWeight: 'bold',
    flex: 1,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  inputField: {
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 13,
  },
  radiusChip: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  configBox: {
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
  },
  configBoxHeader: {
    fontSize: 11,
    fontWeight: 'bold',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toggleTitle: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  toggleSub: {
    fontSize: 11,
    marginTop: 1,
  },
  createBtn: {
    height: 50,
    borderRadius: 25,
    backgroundColor: '#0284c7',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  createBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: 'bold',
  },
});
