import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, TouchableOpacity, FlatList, ActivityIndicator, StyleSheet, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { useToast } from '../../../src/context/ToastContext';
import { ASTRA_MAP } from '../../../src/theme/astraMapTokens';

export default function LocationHistoryScreen() {
  const router = useRouter();
  const { showSuccess, showError } = useToast();

  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await axiosClient.get('/location/history');
      const list = Array.isArray(res.data?.history)
        ? res.data.history
        : Array.isArray(res.data?.data)
        ? res.data.data
        : Array.isArray(res.data)
        ? res.data
        : [];
      setItems(list);
    } catch (e: any) {
      setItems([]);
      setError(e?.response?.data?.message || 'Unable to load location history');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleClear = async () => {
    try {
      await axiosClient.delete('/location/history');
      setItems([]);
      showSuccess('Location history cleared on server');
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Failed to clear history');
    }
  };

  return (
    <View style={s.root}>
      <View style={s.header}>
        <View>
          <Text style={s.h1}>Location History</Text>
          <Text style={s.sub}>Your server-recorded check-ins ({items.length})</Text>
        </View>
        {items.length > 0 && (
          <TouchableOpacity style={s.clearBtn} onPress={handleClear}>
            <MaterialIcons name="delete-outline" size={16} color={ASTRA_MAP.danger} />
            <Text style={s.clearText}>Clear</Text>
          </TouchableOpacity>
        )}
      </View>

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator color={ASTRA_MAP.event} />
        </View>
      ) : error ? (
        <View style={s.center}>
          <Text style={s.errorText}>{error}</Text>
          <TouchableOpacity style={s.retryBtn} onPress={() => loadHistory(true)}>
            <Text style={s.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item, i) => String(item._id || item.id || i)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadHistory(true)} tintColor={ASTRA_MAP.event} />}
          contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 40 }}
          ListEmptyComponent={
            <View style={s.center}>
              <MaterialIcons name="history" size={38} color={ASTRA_MAP.textMuted} />
              <Text style={s.muted}>No location history recorded yet.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const lat = item.location?.coordinates?.[1] ?? item.latitude;
            const lng = item.location?.coordinates?.[0] ?? item.longitude;
            const label = item.placeName || item.address || (typeof lat === 'number' ? `${lat.toFixed(4)}, ${lng.toFixed(4)}` : 'Recorded Point');
            const ts = item.timestamp || item.createdAt ? new Date(item.timestamp || item.createdAt).toLocaleString() : '';
            return (
              <View style={s.card}>
                <View style={s.row}>
                  <MaterialIcons name="place" size={18} color={ASTRA_MAP.event} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.title} numberOfLines={1}>{label}</Text>
                    {!!ts && <Text style={s.time}>{ts}</Text>}
                  </View>
                  {typeof lat === 'number' && typeof lng === 'number' && (
                    <TouchableOpacity
                      style={s.viewBtn}
                      onPress={() =>
                        router.push({
                          pathname: '/(tabs)/location',
                          params: { navLat: String(lat), navLng: String(lng), navName: label },
                        } as any)
                      }
                    >
                      <Text style={s.viewText}>Map</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: ASTRA_MAP.canvas },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
  h1: { color: ASTRA_MAP.textPrimary, fontSize: 20, fontWeight: '700' },
  sub: { color: ASTRA_MAP.textMuted, fontSize: 12, marginTop: 2 },
  clearBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 7, borderRadius: ASTRA_MAP.radiusCard, backgroundColor: ASTRA_MAP.dangerBg, borderWidth: 1, borderColor: ASTRA_MAP.danger },
  clearText: { color: ASTRA_MAP.danger, fontSize: 12, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  muted: { color: ASTRA_MAP.textMuted, fontSize: 13 },
  errorText: { color: ASTRA_MAP.danger, fontSize: 13, textAlign: 'center' },
  retryBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: ASTRA_MAP.radiusCard, backgroundColor: ASTRA_MAP.surfaceRaised, borderWidth: 1, borderColor: ASTRA_MAP.borderStrong },
  retryText: { color: ASTRA_MAP.textPrimary, fontWeight: '600' },
  card: { backgroundColor: ASTRA_MAP.surfaceSolid, borderRadius: ASTRA_MAP.radiusCard, borderWidth: 1, borderColor: ASTRA_MAP.border, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { color: ASTRA_MAP.textPrimary, fontSize: 14, fontWeight: '600' },
  time: { color: ASTRA_MAP.textMuted, fontSize: 11.5, marginTop: 2 },
  viewBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: ASTRA_MAP.radiusCard, backgroundColor: ASTRA_MAP.surfaceRaised, borderWidth: 1, borderColor: ASTRA_MAP.borderStrong },
  viewText: { color: ASTRA_MAP.eventText, fontSize: 12, fontWeight: '700' },
});
