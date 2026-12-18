import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, FlatList, Modal, TextInput,
  ActivityIndicator, StyleSheet, RefreshControl,
} from 'react-native';
import * as Location from 'expo-location';
import { MaterialIcons } from '@expo/vector-icons';
import { locationApi } from '../../../src/services/locationApi';
import { syncBackgroundGeofences, stopBackgroundGeofences } from '../../../src/services/backgroundGeofenceService';
import { useToast } from '../../../src/context/ToastContext';
import { ASTRA_MAP } from '../../../src/theme/astraMapTokens';

export default function LocationGeofencesScreen() {
  const { showSuccess, showError } = useToast();

  const [geofences, setGeofences] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [radius, setRadius] = useState('250');
  const [saving, setSaving] = useState(false);

  const loadGeofences = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await locationApi.getGeofences();
      const list = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : Array.isArray(res?.geofences) ? res.geofences : [];
      setGeofences(list);
      if (list.length > 0) {
        syncBackgroundGeofences(list).catch(() => {});
      } else {
        stopBackgroundGeofences().catch(() => {});
      }
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Failed to load geofences');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showError]);

  useEffect(() => {
    loadGeofences();
  }, [loadGeofences]);

  const handleCreate = async () => {
    if (!name.trim()) {
      showError('Zone name is required');
      return;
    }
    const r = Math.max(50, Math.min(5000, Number(radius) || 250));
    setSaving(true);
    try {
      let latitude = 28.6139;
      let longitude = 77.209;
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.status === 'granted') {
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          latitude = pos.coords.latitude;
          longitude = pos.coords.longitude;
        }
      } catch {}
      await locationApi.createGeofence({ name: name.trim(), radius: r, latitude, longitude, notifyOnEnter: true, notifyOnExit: true });
      showSuccess(`Geofence "${name.trim()}" created`);
      setShowCreate(false);
      setName('');
      loadGeofences(true);
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Could not create geofence');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await locationApi.deleteGeofence(id);
      setGeofences((prev) => {
        const next = prev.filter((g) => String(g._id || g.id) !== id);
        if (next.length > 0) {
          syncBackgroundGeofences(next).catch(() => {});
        } else {
          stopBackgroundGeofences().catch(() => {});
        }
        return next;
      });
      showSuccess('Geofence removed');
    } catch {
      showError('Failed to delete geofence');
    }
  };

  return (
    <View style={s.root}>
      <View style={s.header}>
        <View>
          <Text style={s.h1}>Geofence Zones</Text>
          <Text style={s.sub}>Owner-scoped entry &amp; exit alerts</Text>
        </View>
        <TouchableOpacity style={s.addBtn} onPress={() => setShowCreate(true)}>
          <MaterialIcons name="add" size={18} color={ASTRA_MAP.textPrimary} />
          <Text style={s.addBtnText}>New Zone</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator color={ASTRA_MAP.dating} />
        </View>
      ) : (
        <FlatList
          data={geofences}
          keyExtractor={(item, i) => String(item._id || item.id || i)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadGeofences(true)} tintColor={ASTRA_MAP.dating} />}
          contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 40 }}
          ListEmptyComponent={
            <View style={s.center}>
              <MaterialIcons name="radar" size={38} color={ASTRA_MAP.datingText} />
              <Text style={s.muted}>No geofences configured yet.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const id = String(item._id || item.id);
            return (
              <View style={s.card}>
                <View style={s.cardRow}>
                  <View style={s.iconBox}>
                    <MaterialIcons name="radar" size={20} color={ASTRA_MAP.datingText} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.title}>{item.name || 'Unnamed Zone'}</Text>
                    <Text style={s.subMeta}>Radius: {item.radius || 250}m &bull; Enter/Exit alerts</Text>
                  </View>
                  <TouchableOpacity onPress={() => handleDelete(id)} style={s.delBtn} accessibilityLabel="Delete geofence">
                    <MaterialIcons name="delete-outline" size={19} color={ASTRA_MAP.danger} />
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
        />
      )}

      <Modal visible={showCreate} transparent animationType="slide" onRequestClose={() => setShowCreate(false)}>
        <View style={s.modalBackdrop}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Create Geofence at Current GPS</Text>
            <TextInput style={s.input} placeholder="Zone name (e.g. Home, Office)" placeholderTextColor={ASTRA_MAP.textMuted} value={name} onChangeText={setName} />
            <TextInput style={s.input} placeholder="Radius in meters (50 - 5000)" placeholderTextColor={ASTRA_MAP.textMuted} keyboardType="number-pad" value={radius} onChangeText={setRadius} />
            <View style={s.modalActions}>
              <TouchableOpacity style={s.cancelBtn} onPress={() => setShowCreate(false)}>
                <Text style={s.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.saveBtn} disabled={saving} onPress={handleCreate}>
                <Text style={s.saveText}>{saving ? 'Saving...' : 'Create Zone'}</Text>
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
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: ASTRA_MAP.dating, paddingHorizontal: 12, paddingVertical: 8, borderRadius: ASTRA_MAP.radiusCard },
  addBtnText: { color: ASTRA_MAP.textPrimary, fontWeight: '700', fontSize: 13 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  muted: { color: ASTRA_MAP.textMuted, fontSize: 13 },
  card: { backgroundColor: ASTRA_MAP.surfaceSolid, borderRadius: ASTRA_MAP.radiusCard, borderWidth: 1, borderColor: ASTRA_MAP.fenceStroke, padding: 14 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBox: { width: 40, height: 40, borderRadius: ASTRA_MAP.radiusCard, backgroundColor: ASTRA_MAP.datingBg, alignItems: 'center', justifyContent: 'center' },
  title: { color: ASTRA_MAP.textPrimary, fontSize: 15, fontWeight: '700' },
  subMeta: { color: ASTRA_MAP.textMuted, fontSize: 12, marginTop: 2 },
  delBtn: { padding: 8, borderRadius: ASTRA_MAP.radiusCard, backgroundColor: ASTRA_MAP.dangerBg },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: ASTRA_MAP.surfaceSolid, borderRadius: ASTRA_MAP.radiusCard, borderWidth: 1, borderColor: ASTRA_MAP.borderStrong, padding: 18, gap: 10 },
  modalTitle: { color: ASTRA_MAP.textPrimary, fontSize: 17, fontWeight: '700' },
  input: { backgroundColor: ASTRA_MAP.surfaceRaised, borderWidth: 1, borderColor: ASTRA_MAP.borderStrong, borderRadius: ASTRA_MAP.radiusCard, paddingHorizontal: 12, paddingVertical: 10, color: ASTRA_MAP.textPrimary, fontSize: 14 },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  cancelBtn: { flex: 1, height: 42, borderRadius: ASTRA_MAP.radiusCard, backgroundColor: ASTRA_MAP.surfaceRaised, borderWidth: 1, borderColor: ASTRA_MAP.borderStrong, alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: ASTRA_MAP.textPrimary, fontWeight: '600' },
  saveBtn: { flex: 1, height: 42, borderRadius: ASTRA_MAP.radiusCard, backgroundColor: ASTRA_MAP.dating, alignItems: 'center', justifyContent: 'center' },
  saveText: { color: ASTRA_MAP.textPrimary, fontWeight: '700' },
});
