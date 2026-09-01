import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, StatusBar, Platform, TouchableOpacity,
  FlatList, TextInput, ActivityIndicator, Modal, Alert, ScrollView, Image
} from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { businessesApi } from '../../../src/services/locationApi';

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
  const [businesses, setBusinesses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Create form state
  const [form, setForm] = useState({
    name: '',
    description: '',
    category: 'Restaurant',
    address: '',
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
    } catch (err) {
      setBusinesses([]);
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    if (!form.name.trim() || !form.description.trim() || !form.address.trim()) {
      Alert.alert('Missing Fields', 'Please fill in all required fields.');
      return;
    }
    setCreating(true);

    let latitude = 37.7749;
    let longitude = -122.4194;

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const loc = await Location.getCurrentPositionAsync({});
        latitude = loc.coords.latitude;
        longitude = loc.coords.longitude;
      }
    } catch (e) {}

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

      await businessesApi.create(payload);
      Alert.alert('Success!', 'Your business has been listed.');
      setShowCreateModal(false);
      setForm({ name: '', description: '', category: 'Restaurant', address: '' });
      fetchBusinesses();
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Could not create business. Please try again.');
    } finally {
      setCreating(false);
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
              <Text style={s.metaText} numberOfLines={1}>{item.location.address}</Text>
            </View>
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
      <Modal visible={showCreateModal} animationType="slide" transparent onRequestClose={() => setShowCreateModal(false)}>
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>List a Business</Text>
              <TouchableOpacity onPress={() => setShowCreateModal(false)}>
                <MaterialIcons name="close" size={24} color="#94a3b8" />
              </TouchableOpacity>
            </View>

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
                  <Text style={s.submitBtnText}>List Business</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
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
  catRow: { paddingHorizontal: 16, gap: 8, marginBottom: 8 },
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
});