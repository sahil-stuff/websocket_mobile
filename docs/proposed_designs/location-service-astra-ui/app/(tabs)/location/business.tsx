import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, FlatList, Modal,
  ActivityIndicator, StyleSheet, RefreshControl,
} from 'react-native';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { businessesApi } from '../../../src/services/locationApi';
import { useToast } from '../../../src/context/ToastContext';
import { ASTRA_MAP } from '../../../src/theme/astraMapTokens';

export default function LocationBusinessScreen() {
  const router = useRouter();
  const { showSuccess, showError } = useToast();

  const [items, setItems] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({ lat: 28.6139, lng: 77.209 });

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('cafe');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadBusinesses = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      let lat = coords.lat;
      let lng = coords.lng;
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.status === 'granted') {
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          lat = pos.coords.latitude;
          lng = pos.coords.longitude;
          setCoords({ lat, lng });
        }
      } catch {}

      const res = debouncedSearch
        ? await businessesApi.getAll({ search: debouncedSearch, lat, lng, radius: 50 })
        : await businessesApi.getNearby({ lat, lng, radius: 50 }).catch(() => businessesApi.getAll({ lat, lng }));
      const list = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : Array.isArray(res?.businesses) ? res.businesses : [];
      setItems(list);
    } catch (e: any) {
      setError(e?.response?.data?.message || 'Failed to load nearby places & deals');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [debouncedSearch, coords.lat, coords.lng]);

  useEffect(() => {
    loadBusinesses();
  }, [loadBusinesses]);

  const handleCreate = async () => {
    if (!name.trim()) {
      showError('Business name is required');
      return;
    }
    setSaving(true);
    try {
      await businessesApi.create({
        name: name.trim(),
        category: category.trim() || 'cafe',
        location: {
          type: 'Point',
          coordinates: [coords.lng, coords.lat],
          address: address.trim() || 'Nearby area',
        },
      });
      showSuccess('Business listed');
      setShowCreate(false);
      setName('');
      setAddress('');
      loadBusinesses(true);
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Failed to add business');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={s.root}>
      <View style={s.header}>
        <View>
          <Text style={s.h1}>Deals &amp; Places</Text>
          <Text style={s.sub}>Nearby verified shops, cafes &amp; offers</Text>
        </View>
        <TouchableOpacity style={s.addBtn} onPress={() => setShowCreate(true)}>
          <MaterialIcons name="add" size={18} color="#09080f" />
          <Text style={s.addBtnText}>Add</Text>
        </TouchableOpacity>
      </View>

      <View style={s.searchWrap}>
        <MaterialIcons name="search" size={18} color={ASTRA_MAP.textMuted} />
        <TextInput
          style={s.searchInput}
          placeholder="Search businesses or deals..."
          placeholderTextColor={ASTRA_MAP.textMuted}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator color={ASTRA_MAP.deal} />
        </View>
      ) : error ? (
        <View style={s.center}>
          <Text style={s.errorText}>{error}</Text>
          <TouchableOpacity style={s.retryBtn} onPress={() => loadBusinesses(true)}>
            <Text style={s.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item, i) => String(item._id || item.id || i)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadBusinesses(true)} tintColor={ASTRA_MAP.deal} />}
          contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 40 }}
          ListEmptyComponent={
            <View style={s.center}>
              <MaterialIcons name="storefront" size={36} color={ASTRA_MAP.textMuted} />
              <Text style={s.muted}>No nearby places found.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const bLat = item.location?.coordinates?.[1] ?? item.latitude;
            const bLng = item.location?.coordinates?.[0] ?? item.longitude;
            const addr =
              typeof item.location?.address === 'string'
                ? item.location.address
                : item.location?.address?.formatted || item.address?.formatted || 'Nearby area';
            return (
              <View style={s.card}>
                <View style={s.cardTop}>
                  <View style={s.dealBadge}>
                    <MaterialIcons name="local-offer" size={13} color={ASTRA_MAP.deal} />
                    <Text style={s.dealText}>{(item.category || 'PLACE').toUpperCase()}</Text>
                  </View>
                  {typeof item.rating === 'number' && (
                    <Text style={s.rating}>★ {item.rating.toFixed(1)}</Text>
                  )}
                </View>
                <Text style={s.title}>{item.name || item.title}</Text>
                <Text style={s.addr} numberOfLines={2}>{addr}</Text>
                {typeof bLat === 'number' && typeof bLng === 'number' && (
                  <TouchableOpacity
                    style={s.mapBtn}
                    onPress={() =>
                      router.push({
                        pathname: '/(tabs)/location',
                        params: { navLat: String(bLat), navLng: String(bLng), navName: item.name || 'Place' },
                      } as any)
                    }
                  >
                    <MaterialIcons name="map" size={16} color={ASTRA_MAP.textPrimary} />
                    <Text style={s.mapBtnText}>Locate on Alive Map</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          }}
        />
      )}

      <Modal visible={showCreate} transparent animationType="slide" onRequestClose={() => setShowCreate(false)}>
        <View style={s.modalBackdrop}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Add Business / Deal</Text>
            <TextInput style={s.input} placeholder="Business name *" placeholderTextColor={ASTRA_MAP.textMuted} value={name} onChangeText={setName} />
            <TextInput style={s.input} placeholder="Category (cafe, gym, restaurant)" placeholderTextColor={ASTRA_MAP.textMuted} value={category} onChangeText={setCategory} />
            <TextInput style={s.input} placeholder="Street address" placeholderTextColor={ASTRA_MAP.textMuted} value={address} onChangeText={setAddress} />
            <View style={s.row}>
              <TouchableOpacity style={s.mapBtn} onPress={() => setShowCreate(false)}>
                <Text style={s.mapBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.mapBtn, { backgroundColor: ASTRA_MAP.deal, borderColor: ASTRA_MAP.deal }]} disabled={saving} onPress={handleCreate}>
                <Text style={[s.mapBtnText, { color: '#09080f', fontWeight: '700' }]}>{saving ? 'Saving...' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: ASTRA_MAP.canvas },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
  h1: { color: ASTRA_MAP.textPrimary, fontSize: 20, fontWeight: '700' },
  sub: { color: ASTRA_MAP.textMuted, fontSize: 12, marginTop: 2 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: ASTRA_MAP.deal, paddingHorizontal: 12, paddingVertical: 8, borderRadius: ASTRA_MAP.radiusCard },
  addBtnText: { color: '#09080f', fontWeight: '700', fontSize: 13 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.surfaceSolid,
    borderWidth: 1,
    borderColor: ASTRA_MAP.borderStrong,
  },
  searchInput: { flex: 1, color: ASTRA_MAP.textPrimary, fontSize: 14 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  muted: { color: ASTRA_MAP.textMuted, fontSize: 13 },
  errorText: { color: ASTRA_MAP.danger, fontSize: 13, textAlign: 'center' },
  retryBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: ASTRA_MAP.radiusCard, backgroundColor: ASTRA_MAP.surfaceRaised, borderWidth: 1, borderColor: ASTRA_MAP.borderStrong },
  retryText: { color: ASTRA_MAP.textPrimary, fontWeight: '600' },
  card: { backgroundColor: ASTRA_MAP.surfaceSolid, borderRadius: ASTRA_MAP.radiusCard, borderWidth: 1, borderColor: ASTRA_MAP.border, padding: 14 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  dealBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: ASTRA_MAP.radiusPill, backgroundColor: ASTRA_MAP.dealBg, borderWidth: 1, borderColor: ASTRA_MAP.deal },
  dealText: { color: ASTRA_MAP.dealText, fontSize: 10.5, fontWeight: '700' },
  rating: { color: ASTRA_MAP.dealText, fontSize: 12.5, fontWeight: '700' },
  title: { color: ASTRA_MAP.textPrimary, fontSize: 16, fontWeight: '700' },
  addr: { color: ASTRA_MAP.textSecondary, fontSize: 12.5, marginTop: 4 },
  mapBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 38, marginTop: 12, borderRadius: ASTRA_MAP.radiusCard, backgroundColor: ASTRA_MAP.surfaceRaised, borderWidth: 1, borderColor: ASTRA_MAP.borderStrong },
  mapBtnText: { color: ASTRA_MAP.textPrimary, fontSize: 13, fontWeight: '600' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: ASTRA_MAP.surfaceSolid, borderRadius: ASTRA_MAP.radiusCard, borderWidth: 1, borderColor: ASTRA_MAP.borderStrong, padding: 18, gap: 10 },
  modalTitle: { color: ASTRA_MAP.textPrimary, fontSize: 17, fontWeight: '700' },
  input: { backgroundColor: ASTRA_MAP.surfaceRaised, borderWidth: 1, borderColor: ASTRA_MAP.borderStrong, borderRadius: ASTRA_MAP.radiusCard, paddingHorizontal: 12, paddingVertical: 10, color: ASTRA_MAP.textPrimary, fontSize: 14 },
  row: { flexDirection: 'row', gap: 10 },
});
