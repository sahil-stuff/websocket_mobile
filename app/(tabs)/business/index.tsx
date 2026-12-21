import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView, Image,
  StyleSheet, Platform, StatusBar, ActivityIndicator
} from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { businessesApi } from '../../../src/services/locationApi';
import { useToast } from '../../../src/context/ToastContext';

export default function BusinessDiscoverScreen() {
  const router = useRouter();
  const { showSuccess, showError, showInfo } = useToast();
  const [businesses, setBusinesses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    businessesApi.getAll()
      .then((res) => {
        setBusinesses(res.data || res || []);
      })
      .catch((err) => {
        console.error('Error fetching businesses', err);
        showError('Could not fetch businesses');
        setBusinesses([]);
      })
      .finally(() => setLoading(false));
  }, []);

  const featured = businesses.length > 0 ? businesses[0] : null;

  return (
    <View style={s.root}>
      {/* Header */}
      <View style={s.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => router.back()} style={s.iconBtn}>
            <MaterialIcons name="arrow-back" size={20} color="#cbd5e1" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Business</Text>
        </View>
        <TouchableOpacity style={s.iconBtn} onPress={() => router.push('/(tabs)/location/business' as any)}>
          <MaterialIcons name="add-business" size={20} color="#0ea5e9" />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color="#0ea5e9" />
        </View>
      ) : (
      <ScrollView contentContainerStyle={s.content}>
        
        {/* Search Box */}
        <View style={s.searchBox}>
          <MaterialIcons name="search" size={18} color="#94a3b8" />
          <TextInput
            placeholder="Search businesses, services..."
            placeholderTextColor="#64748b"
            style={s.searchInput}
          />
        </View>

        {/* Categories */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.categoryList}>
          <View style={[s.categoryPill, { backgroundColor: 'rgba(14,165,233,0.2)', borderColor: 'rgba(14,165,233,0.5)' }]}>
            <MaterialIcons name="restaurant" size={16} color="#38bdf8" />
            <Text style={[s.categoryText, { color: '#e0f2fe' }]}>Restaurants</Text>
          </View>
          <View style={[s.categoryPill, { opacity: 0.7 }]}>
            <MaterialIcons name="shopping-bag" size={16} color="#94a3b8" />
            <Text style={s.categoryText}>Retail</Text>
          </View>
          <View style={[s.categoryPill, { opacity: 0.7 }]}>
            <MaterialIcons name="handyman" size={16} color="#94a3b8" />
            <Text style={s.categoryText}>Services</Text>
          </View>
        </ScrollView>

        {/* Featured Business Card */}
        {featured && (
        <View style={s.card}>
          <Image 
            source={{ uri: featured.imageUrl || featured.coverImage || 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&q=80&w=800' }}
            style={s.cardImage}
          />
          <View style={s.featuredBadge}>
            <Text style={s.featuredText}>FEATURED</Text>
          </View>
          <TouchableOpacity style={s.favBtn} onPress={() => showSuccess('Added to saved businesses')}>
            <MaterialIcons name="favorite-border" size={16} color="#ffffff" />
          </TouchableOpacity>
          
          <View style={s.cardInfo}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
              <Text style={s.businessTitle}>{featured.name}</Text>
              <View style={s.ratingBadge}>
                <MaterialIcons name="star" size={12} color="#facc15" />
                <Text style={s.ratingText}>{featured.rating || '4.9'}</Text>
              </View>
            </View>
            <Text style={s.businessDesc}>{featured.description || 'Artisan coffee and freshly baked pastries in a cozy, modern atmosphere.'}</Text>
            
            <View style={s.metaRow}>
              <View style={s.metaItem}>
                <MaterialIcons name="location-on" size={14} color="#38bdf8" />
                <Text style={s.metaText}>{featured.distance ? `${featured.distance} mi away` : '0.8 mi away'}</Text>
              </View>
              <View style={s.metaItem}>
                <MaterialIcons name="schedule" size={14} color="#34d399" />
                <Text style={s.metaText}>{featured.isOpen ? 'Open Now' : 'Open until 8 PM'}</Text>
              </View>
            </View>
          </View>
        </View>
        )}

        {/* All Businesses List */}
        {businesses.length > 1 && (
          <View style={{ gap: 12, marginTop: 12 }}>
            <Text style={{ color: '#e2e8f0', fontSize: 14, fontWeight: 'bold' }}>All Nearby Places</Text>
            {businesses.slice(1).map((b, i) => (
              <View key={b._id || b.id || i} style={[s.card, { padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
                <Image source={{ uri: b.imageUrl || b.coverImage || 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&q=80&w=200' }} style={{ width: 60, height: 60, borderRadius: 12 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 14 }}>{b.name}</Text>
                  <Text style={{ color: '#94a3b8', fontSize: 12, marginTop: 2 }} numberOfLines={1}>{b.category || b.description || 'Local Business'}</Text>
                </View>
                <View style={s.ratingBadge}>
                  <MaterialIcons name="star" size={12} color="#facc15" />
                  <Text style={s.ratingText}>{b.rating || '4.8'}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

      </ScrollView>
      )}
    </View>
  );
}

const GLASS = {
  backgroundColor: 'rgba(15, 23, 42, 0.75)',
  borderWidth: 1,
  borderColor: 'rgba(255, 255, 255, 0.1)',
};

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingBottom: 14,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 12 : 12,
    ...GLASS, borderTopWidth: 0, borderLeftWidth: 0, borderRightWidth: 0,
  },
  iconBtn: {
    width: 40, height: 40, borderRadius: 20, ...GLASS,
    alignItems: 'center', justifyContent: 'center'
  },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#ffffff' },
  content: { padding: 16, gap: 20, paddingBottom: 40 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    ...GLASS, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12,
  },
  searchInput: { flex: 1, color: '#ffffff', fontSize: 14 },
  categoryList: { flexDirection: 'row' },
  categoryPill: {
    ...GLASS, flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 16, paddingVertical: 8, borderRadius: 12, marginRight: 12
  },
  categoryText: { color: '#cbd5e1', fontSize: 13, fontWeight: 'bold' },
  card: {
    borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden', backgroundColor: '#0f172a'
  },
  cardImage: { width: '100%', height: 180 },
  featuredBadge: {
    position: 'absolute', top: 12, left: 12,
    backgroundColor: '#0ea5e9', paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.5, shadowRadius: 4
  },
  featuredText: { color: '#ffffff', fontSize: 9, fontWeight: 'bold', letterSpacing: 1 },
  favBtn: {
    position: 'absolute', top: 12, right: 12,
    width: 32, height: 32, borderRadius: 16, ...GLASS,
    alignItems: 'center', justifyContent: 'center'
  },
  cardInfo: { ...GLASS, padding: 20, borderBottomWidth: 0, borderLeftWidth: 0, borderRightWidth: 0, marginTop: -20, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  businessTitle: { fontSize: 18, fontWeight: 'bold', color: '#ffffff' },
  ratingBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: 'rgba(234,179,8,0.2)', borderWidth: 1, borderColor: 'rgba(234,179,8,0.3)',
    paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6
  },
  ratingText: { color: '#fef08a', fontSize: 12, fontWeight: 'bold' },
  businessDesc: { color: '#94a3b8', fontSize: 13, marginBottom: 16, lineHeight: 18 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { color: '#cbd5e1', fontSize: 12 }
});
