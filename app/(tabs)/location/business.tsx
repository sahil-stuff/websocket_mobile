import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, StatusBar, Platform, TouchableOpacity,
  FlatList, TextInput, ActivityIndicator, Modal, ScrollView, Image, Alert
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSelector } from 'react-redux';
import { MaterialIcons } from '@expo/vector-icons';
import { businessesApi } from '../../../src/services/locationApi';
import { RootState } from '../../../src/store';
import { LeafletMapView } from '../../../src/components/map/LeafletMapView';
import ModalWrapper from '../../../src/components/ui/ModalWrapper';
import { useToast } from '../../../src/context/ToastContext';

import { startExternalNavigation } from '../../../src/utils/navigationHelper';
import * as Location from 'expo-location';

const CATEGORY_MAP: Record<string, string> = {
  'Restaurant': 'restaurant',
  'Cafe': 'cafe',
  'Retail': 'shop',
  'Service': 'service',
  'Gym': 'gym',
  'Salon': 'spa',
  'Hotel': 'hotel',
  'Other': 'other'
};

const CATEGORIES = ['Restaurant', 'Cafe', 'Retail', 'Service', 'Gym', 'Salon', 'Hotel', 'Other'];

export default function BusinessDiscoverScreen() {
  const router = useRouter();
  const { showSuccess, showError, showInfo } = useToast();
  const currentUser = useSelector((state: RootState) => state.auth?.user);
  const currentUserId = currentUser?._id || (currentUser as any)?.id;
  const [businesses, setBusinesses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingBusiness, setEditingBusiness] = useState<any | null>(null);

  // Create form state
  const [form, setForm] = useState({
    name: '',
    description: '',
    category: 'Restaurant',
    address: '',
  });

  // Location picker state
  const [selectedLocation, setSelectedLocation] = useState<{
    latitude: number;
    longitude: number;
    address?: string;
  } | null>(null);
  const [locating, setLocating] = useState(false);
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{ latitude: number; longitude: number }>({
    latitude: 28.6139,
    longitude: 77.2090,
  });

  const [creating, setCreating] = useState(false);

  useEffect(() => {
    fetchBusinesses();
  }, [activeCategory, search]);

  const fetchBusinesses = async () => {
    setLoading(true);
    try {
      const res = await businessesApi.getAll({
        category: activeCategory ? (CATEGORY_MAP[activeCategory] || activeCategory.toLowerCase()) : undefined,
        search: search || undefined,
      });
      const list = res.data?.businesses || res.data || (Array.isArray(res) ? res : []);
      setBusinesses(Array.isArray(list) ? list : []);
    } catch (err: any) {
      setBusinesses([]);
      showError(err?.response?.data?.message || 'Could not load businesses. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleUseGPS = async () => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        showError('Location permission is required to detect current GPS.');
        return;
      }
      const loc = await Location.getCurrentPositionAsync({});
      const lat = loc.coords.latitude;
      const lng = loc.coords.longitude;

      let formattedAddr = form.address.trim();
      try {
        const geocoded = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
        if (geocoded && geocoded.length > 0) {
          const place = geocoded[0];
          const parts = [place.name || place.street, place.district || place.subregion || place.city, place.region, place.country].filter(Boolean);
          if (parts.length > 0) {
            formattedAddr = parts.join(', ');
          }
        }
      } catch (gErr) {}

      setSelectedLocation({ latitude: lat, longitude: lng, address: formattedAddr });
      setPickedCoords({ latitude: lat, longitude: lng });
      if (formattedAddr) {
        setForm(prev => ({ ...prev, address: formattedAddr }));
      }
      showInfo(`GPS Location Set: [${lat.toFixed(4)}, ${lng.toFixed(4)}]`);
    } catch (err) {
      showError('Could not fetch GPS location. Please pick location on the map.');
    } finally {
      setLocating(false);
    }
  };

  const handleConfirmMapPin = async (coords: { latitude: number; longitude: number }) => {
    const { latitude: lat, longitude: lng } = coords;
    let formattedAddr = form.address.trim();
    try {
      const geocoded = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
      if (geocoded && geocoded.length > 0) {
        const place = geocoded[0];
        const parts = [place.name || place.street, place.district || place.subregion || place.city, place.region, place.country].filter(Boolean);
        if (parts.length > 0) {
          formattedAddr = parts.join(', ');
        }
      }
    } catch (gErr) {}

    setSelectedLocation({ latitude: lat, longitude: lng, address: formattedAddr });
    if (formattedAddr) {
      setForm(prev => ({ ...prev, address: formattedAddr }));
    }
    setShowMapPicker(false);
  };

  const handleCreate = async () => {
    if (!form.name.trim() || !form.description.trim() || !form.address.trim()) {
      showError('Please fill in all required fields.');
      return;
    }

    setCreating(true);

    let latitude = selectedLocation?.latitude || 28.6139;
    let longitude = selectedLocation?.longitude || 77.2090;

    // If no explicit location selected yet, attempt fast GPS fetch
    if (!selectedLocation) {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const loc = await Location.getCurrentPositionAsync({});
          latitude = loc.coords.latitude;
          longitude = loc.coords.longitude;
        }
      } catch (e) {}
    }

    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
        category: CATEGORY_MAP[form.category] || 'other',
        address: { formatted: form.address.trim() },
        location: {
          type: 'Point',
          coordinates: [longitude, latitude]
        }
      };

      if (editingBusiness) {
        await businessesApi.update(editingBusiness._id, {
          ...payload,
          __v: editingBusiness.__v,
        });
        showSuccess('Business updated!');
      } else {
        await businessesApi.create(payload);
        showSuccess('Your business has been listed!');
      }
      setShowCreateModal(false);
      setEditingBusiness(null);
      setForm({ name: '', description: '', category: 'Restaurant', address: '' });
      setSelectedLocation(null);
      fetchBusinesses();
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Could not save business. Please try again.');
    } finally {
      setCreating(false);
    }
  };

  const handleEditBusiness = (item: any) => {
    const matchedCat = Object.entries(CATEGORY_MAP).find(([, val]) => val === item.category)?.[0] || 'Other';
    const addr = typeof item.location?.address === 'string'
      ? item.location.address
      : item.location?.address?.formatted || '';
    setEditingBusiness(item);
    setForm({
      name: item.name || '',
      description: item.description || '',
      category: matchedCat,
      address: addr,
    });
    if (Array.isArray(item.location?.coordinates) && item.location.coordinates.length === 2) {
      setSelectedLocation({
        latitude: item.location.coordinates[1],
        longitude: item.location.coordinates[0],
        address: addr,
      });
    } else {
      setSelectedLocation(null);
    }
    setShowCreateModal(true);
  };

  const handleDeleteBusiness = (item: any) => {
    const performDelete = async () => {
      try {
        await businessesApi.delete(item._id);
        showSuccess('Business removed');
        fetchBusinesses();
      } catch (err: any) {
        showError(err?.response?.data?.message || 'Failed to delete business.');
      }
    };
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        if (!window.confirm(`Remove "${item.name}" from the map?`)) return;
      }
      performDelete();
    } else {
      Alert.alert('Delete Business', `Remove "${item.name}" from the map?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: performDelete },
      ]);
    }
  };

  const renderBusiness = ({ item }: { item: any }) => (
    <View style={s.businessCard}>
      {item.imageUrl || item.coverImage ? (
        <Image source={{ uri: item.imageUrl || item.coverImage }} style={s.businessImage} />
      ) : (
        <View style={[s.businessImage, { justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(59,130,246,0.15)' }]}>
          <MaterialIcons name="storefront" size={40} color="#3b82f6" />
        </View>
      )}
      <View style={s.businessInfo}>
        <View style={s.businessRow}>
          <Text style={s.businessName} numberOfLines={1}>{item.name}</Text>
          <View style={[s.badge, { backgroundColor: item.isOpen ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.1)' }]}>
            <Text style={[s.badgeText, { color: item.isOpen ? '#22c55e' : '#ef4444' }]}>
              {item.isOpen ? 'Open' : 'Closed'}
            </Text>
          </View>
        </View>
        <Text style={s.businessCategory}>{item.category}</Text>
        <Text style={s.businessDesc} numberOfLines={2}>{item.description}</Text>
        <View style={s.businessMeta}>
          <View style={s.metaItem}>
            <MaterialIcons name="star" size={14} color="#f59e0b" />
            <Text style={s.metaText}>{item.rating?.toFixed(1) || '—'} ({item.reviewCount || 0})</Text>
          </View>
          {item.location?.address && (
            <View style={s.metaItem}>
              <MaterialIcons name="place" size={14} color="#94a3b8" />
              <Text style={s.metaText} numberOfLines={1}>
                {typeof item.location.address === 'string' ? item.location.address : item.location.address?.formatted || ''}
              </Text>
            </View>
          )}
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          <TouchableOpacity 
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#0d59f2', paddingVertical: 8, borderRadius: 10 }}
            onPress={() => {
              const coords = item.location?.coordinates;
              if (coords && coords.length === 2) {
                router.push({
                  pathname: '/(tabs)/location',
                  params: { navLat: coords[1], navLng: coords[0], navName: item.name }
                } as any);
              } else {
                showError('Business location coordinates unavailable.');
              }
            }}
          >
            <MaterialIcons name="navigation" size={16} color="#ffffff" />
            <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: 'bold' }}>Navigate</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center' }}
            onPress={() => {
              const coords = item.location?.coordinates;
              if (coords && coords.length === 2) {
                startExternalNavigation(coords[1], coords[0], item.name);
              } else {
                showError('Business location coordinates unavailable.');
              }
            }}
          >
            <MaterialIcons name="open-in-new" size={16} color="#3b82f6" />
          </TouchableOpacity>

          {currentUserId && String(item.owner?._id || item.owner) === String(currentUserId) && (
            <>
              <TouchableOpacity
                style={{ paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: 'rgba(59,130,246,0.15)', justifyContent: 'center', alignItems: 'center' }}
                onPress={() => handleEditBusiness(item)}
              >
                <MaterialIcons name="edit" size={16} color="#60a5fa" />
              </TouchableOpacity>
              <TouchableOpacity
                style={{ paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: 'rgba(239,68,68,0.15)', justifyContent: 'center', alignItems: 'center' }}
                onPress={() => handleDeleteBusiness(item)}
              >
                <MaterialIcons name="delete-outline" size={16} color="#f87171" />
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </View>
  );

  return (
    <View style={s.container}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.iconBtn}>
          <MaterialIcons name="arrow-back" size={20} color="#cbd5e1" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Nearby Businesses</Text>
        <TouchableOpacity style={[s.iconBtn, { backgroundColor: '#0d59f2' }]} onPress={() => setShowCreateModal(true)}>
          <MaterialIcons name="add" size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      {/* Search */}
      <View style={s.searchBar}>
        <MaterialIcons name="search" size={18} color="#64748b" />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search businesses..."
          placeholderTextColor="#64748b"
          style={s.searchInput}
        />
      </View>

      {/* Category Filter */}
      <View style={{ height: 46, justifyContent: 'center', marginBottom: 4 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.catRow}>
          {['All', ...CATEGORIES].map((cat) => (
            <TouchableOpacity
              key={cat}
              style={[s.catPill, (cat === 'All' ? !activeCategory : activeCategory === cat) && s.catPillActive]}
              onPress={() => setActiveCategory(cat === 'All' ? '' : cat)}
            >
              <Text style={[s.catPillText, (cat === 'All' ? !activeCategory : activeCategory === cat) && s.catPillTextActive]}>
                {cat}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Business List */}
      {loading ? (
        <ActivityIndicator size="large" color="#3b82f6" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={businesses}
          keyExtractor={(item) => item._id}
          renderItem={renderBusiness}
          contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 100 }}
          ListEmptyComponent={
            <View style={s.empty}>
              <MaterialIcons name="storefront" size={48} color="#334155" />
              <Text style={s.emptyTitle}>No businesses found</Text>
              <Text style={s.emptySubtitle}>Be the first to list your business!</Text>
              <TouchableOpacity style={s.createBtn} onPress={() => setShowCreateModal(true)}>
                <Text style={s.createBtnText}>+ List a Business</Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      {/* Create Business Modal */}
      <ModalWrapper
        visible={showCreateModal}
        title={editingBusiness ? 'Edit Business' : 'List a Business'}
        onClose={() => {
          setShowCreateModal(false);
          setEditingBusiness(null);
          setForm({ name: '', description: '', category: 'Restaurant', address: '' });
          setSelectedLocation(null);
        }}
        maxModalHeight="85%"
      >
        <ScrollView showsVerticalScrollIndicator={false}>
          <Text style={s.fieldLabel}>Business Name *</Text>
          <TextInput
            value={form.name}
            onChangeText={(v) => setForm({ ...form, name: v })}
            placeholder="e.g. The Coffee House"
            placeholderTextColor="#475569"
            style={s.input}
          />

          <Text style={s.fieldLabel}>Description *</Text>
          <TextInput
            value={form.description}
            onChangeText={(v) => setForm({ ...form, description: v })}
            placeholder="Describe your business..."
            placeholderTextColor="#475569"
            style={[s.input, { height: 80, textAlignVertical: 'top' }]}
            multiline
          />

          <Text style={s.fieldLabel}>Category *</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {CATEGORIES.map((cat) => (
                <TouchableOpacity
                  key={cat}
                  style={[s.catPill, form.category === cat && s.catPillActive]}
                  onPress={() => setForm({ ...form, category: cat })}
                >
                  <Text style={[s.catPillText, form.category === cat && s.catPillTextActive]}>{cat}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>

          <Text style={s.fieldLabel}>Map Pin Location *</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
            <TouchableOpacity style={s.locationPickerBtn} onPress={handleUseGPS} disabled={locating}>
              {locating ? (
                <ActivityIndicator size="small" color="#3b82f6" />
              ) : (
                <>
                  <MaterialIcons name="my-location" size={18} color="#3b82f6" />
                  <Text style={s.locationPickerBtnText}>Use GPS</Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.locationPickerBtn, { borderColor: '#8b5cf6' }]}
              onPress={() => {
                if (selectedLocation) {
                  setPickedCoords({ latitude: selectedLocation.latitude, longitude: selectedLocation.longitude });
                }
                setShowMapPicker(true);
              }}
            >
              <MaterialIcons name="map" size={18} color="#8b5cf6" />
              <Text style={[s.locationPickerBtnText, { color: '#8b5cf6' }]}>Pick on Map</Text>
            </TouchableOpacity>
          </View>

          {selectedLocation && (
            <View style={s.selectedLocBadge}>
              <MaterialIcons name="place" size={18} color="#22c55e" />
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#22c55e', fontWeight: 'bold', fontSize: 12 }}>Pin Coordinates Selected</Text>
                <Text style={{ color: '#94a3b8', fontSize: 11 }} numberOfLines={1}>
                  Lat: {selectedLocation.latitude.toFixed(4)}, Lng: {selectedLocation.longitude.toFixed(4)}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedLocation(null)}>
                <MaterialIcons name="close" size={16} color="#64748b" />
              </TouchableOpacity>
            </View>
          )}

          <Text style={s.fieldLabel}>Address *</Text>
          <TextInput
            value={form.address}
            onChangeText={(v) => setForm({ ...form, address: v })}
            placeholder="e.g. 123 Main St, City"
            placeholderTextColor="#475569"
            style={s.input}
          />

          <TouchableOpacity style={s.submitBtn} onPress={handleCreate} disabled={creating}>
            {creating ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={s.submitBtnText}>{editingBusiness ? 'Save Changes' : 'List Business'}</Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </ModalWrapper>

      {/* Map Location Picker Sub-Modal */}
      <Modal visible={showMapPicker} animationType="slide" transparent={false} onRequestClose={() => setShowMapPicker(false)}>
        <View style={{ flex: 1, backgroundColor: '#090d16' }}>
          <View style={s.header}>
            <TouchableOpacity onPress={() => setShowMapPicker(false)} style={s.iconBtn}>
              <MaterialIcons name="arrow-back" size={20} color="#cbd5e1" />
            </TouchableOpacity>
            <Text style={s.headerTitle}>Tap / Select Location Pin</Text>
            <TouchableOpacity style={[s.iconBtn, { backgroundColor: '#22c55e' }]} onPress={() => handleConfirmMapPin(pickedCoords)}>
              <MaterialIcons name="check" size={20} color="#fff" />
            </TouchableOpacity>
          </View>

          <View style={{ flex: 1 }}>
            <LeafletMapView
              region={{
                latitude: pickedCoords.latitude,
                longitude: pickedCoords.longitude,
                latitudeDelta: 0.01,
                longitudeDelta: 0.01
              }}
              currentLocation={pickedCoords}
              markers={[
                {
                  id: 'selected_pin',
                  latitude: pickedCoords.latitude,
                  longitude: pickedCoords.longitude,
                  title: 'Store Location',
                  type: 'business',
                }
              ]}
              onMarkerPress={() => {}}
              onLongPress={(coords) => setPickedCoords(coords)}
            />

            <View style={s.mapPickerFooter}>
              <Text style={s.mapPickerCoordsText}>
                📍 Lat: {pickedCoords.latitude.toFixed(5)}, Lng: {pickedCoords.longitude.toFixed(5)}
              </Text>
              <TouchableOpacity style={s.confirmLocationBtn} onPress={() => handleConfirmMapPin(pickedCoords)}>
                <Text style={s.confirmLocationBtnText}>Confirm Location Pin</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const GLASS = {
  backgroundColor: 'rgba(15, 23, 42, 0.8)',
  borderWidth: 1,
  borderColor: 'rgba(255,255,255,0.1)',
};

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#090d16' },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingBottom: 12,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 8 : 48,
    backgroundColor: 'rgba(15,23,42,0.95)',
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  headerTitle: { fontSize: 18, fontWeight: 'bold', color: '#fff' },
  iconBtn: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10, margin: 16,
    ...GLASS, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10,
  },
  searchInput: { flex: 1, color: '#fff', fontSize: 14 },
  catRow: { paddingHorizontal: 16, gap: 8, marginBottom: 8, alignItems: 'center' },
  catPill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  catPillActive: { backgroundColor: '#3b82f6', borderColor: '#3b82f6' },
  catPillText: { color: '#94a3b8', fontSize: 13, fontWeight: '600' },
  catPillTextActive: { color: '#fff' },

  businessCard: { ...GLASS, borderRadius: 18, overflow: 'hidden' },
  businessImage: { width: '100%', height: 160 },
  businessInfo: { padding: 14, gap: 6 },
  businessRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  businessName: { fontSize: 16, fontWeight: 'bold', color: '#fff', flex: 1, marginRight: 8 },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 },
  badgeText: { fontSize: 11, fontWeight: 'bold' },
  businessCategory: { fontSize: 12, color: '#3b82f6', fontWeight: '600' },
  businessDesc: { fontSize: 13, color: '#94a3b8', lineHeight: 19 },
  businessMeta: { flexDirection: 'row', gap: 14, marginTop: 4 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 12, color: '#64748b', flex: 1 },

  empty: { alignItems: 'center', marginTop: 60, gap: 10 },
  emptyTitle: { color: '#475569', fontSize: 16, fontWeight: 'bold' },
  emptySubtitle: { color: '#334155', fontSize: 13 },
  createBtn: { marginTop: 8, backgroundColor: '#0d59f2', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12 },
  createBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: '#0f172a', borderTopLeftRadius: 28, borderTopRightRadius: 28,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    padding: 20, maxHeight: '90%',
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#fff' },
  fieldLabel: { fontSize: 13, color: '#94a3b8', fontWeight: '600', marginBottom: 8 },
  input: {
    backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 12,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 14, paddingVertical: 12, color: '#fff', fontSize: 14, marginBottom: 16,
  },
  submitBtn: {
    backgroundColor: '#0d59f2', borderRadius: 14,
    paddingVertical: 14, alignItems: 'center', marginTop: 8, marginBottom: 24,
  },
  submitBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },

  locationPickerBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: '#3b82f6',
  },
  locationPickerBtnText: { color: '#3b82f6', fontSize: 13, fontWeight: 'bold' },
  selectedLocBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: 'rgba(34,197,94,0.1)', borderWidth: 1, borderColor: 'rgba(34,197,94,0.3)',
    borderRadius: 12, padding: 10, marginBottom: 16,
  },
  mapPickerFooter: {
    position: 'absolute', bottom: 30, left: 16, right: 16,
    backgroundColor: 'rgba(15,23,42,0.92)', borderRadius: 16, padding: 16,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', gap: 12,
    alignItems: 'center',
  },
  mapPickerCoordsText: { color: '#fff', fontWeight: 'bold', fontSize: 13 },
  confirmLocationBtn: {
    width: '100%', backgroundColor: '#22c55e', borderRadius: 12,
    paddingVertical: 12, alignItems: 'center',
  },
  confirmLocationBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
});