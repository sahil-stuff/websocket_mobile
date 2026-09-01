import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, FlatList, ActivityIndicator, Modal, TextInput, Switch, Alert, ScrollView, StyleSheet } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../../src/store';
import { fetchGeofences } from '../../../src/features/location/locationSlice';
import { locationApi } from '../../../src/services/locationApi';
import { MaterialIcons } from '@expo/vector-icons';
import * as Location from 'expo-location';

export default function GeofencesScreen() {
  const dispatch = useDispatch();
  const geofences = useSelector((state: RootState) => state.location.activeGeofences || []);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);

  // New Geofence State
  const [name, setName] = useState('');
  const [radius, setRadius] = useState(500);
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [notifyOnEnter, setNotifyOnEnter] = useState(true);
  const [notifyOnExit, setNotifyOnExit] = useState(false);
  const [enterMessage, setEnterMessage] = useState('');
  const [exitMessage, setExitMessage] = useState('');

  // Privacy State
  const [ghostMode, setGhostMode] = useState(false);
  const [fuzzyLocation, setFuzzyLocation] = useState(false);
  const [fuzzyRadius, setFuzzyRadius] = useState(500);
  const [visibility, setVisibility] = useState('Everyone');

  useEffect(() => {
    loadGeofences();
  }, []);

  const loadGeofences = async () => {
    try {
      const res = await locationApi.getGeofences();
      // The Redux slice will be updated by the thunk, but we can also set local state if needed
      dispatch(fetchGeofences() as any);
    } catch (e) {
      console.error(e);
    }
  };

  const handleDelete = (id: string) => {
    Alert.alert('Delete', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', onPress: async () => {
          try {
            await locationApi.deleteGeofence(id);
            loadGeofences();
          } catch (e) {
            console.error(e);
          }
      }, style: 'destructive'}
    ]);
  };

  const handleCreate = async () => {
    if (!name.trim()) {
      Alert.alert('Validation Error', 'Please enter a name for the geofence zone.');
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
      Alert.alert('Location Required', 'Please enter or pick valid coordinates (Latitude & Longitude).');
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
        enterMessage,
        exitMessage,
      });
      setModalVisible(false);
      setName('');
      setEnterMessage('');
      setExitMessage('');
      loadGeofences();
      Alert.alert('Success', 'Geofence zone created successfully!');
    } catch (e: any) {
      console.error(e);
      Alert.alert('Error', e?.response?.data?.message || 'Failed to create geofence');
    } finally {
      setLoading(false);
    }
  };

  const useCurrentLocation = async () => {
    let { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission to access location was denied');
      return;
    }
    let location = await Location.getCurrentPositionAsync({});
    setLat(location.coords.latitude.toString());
    setLng(location.coords.longitude.toString());
  };

  const updatePrivacy = async (key: string, value: any) => {
    try {
      await locationApi.updatePrivacy({ [key]: value });
    } catch (e) {
      console.error('Failed to update privacy settings', e);
    }
  };

  const clearHistory = () => {
    Alert.alert('Clear History', 'Are you sure you want to delete all location history?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', onPress: async () => {
          try {
            await locationApi.updatePrivacy({ clearHistory: true });
            Alert.alert('Success', 'History cleared');
          } catch (e) {
            console.error(e);
          }
      }, style: 'destructive' }
    ]);
  };

  const renderGeofence = ({ item }: { item: any }) => (
    <View style={styles.card}>
      <View style={{ flex: 1 }}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>{item.name}</Text>
          <View style={[styles.statusDot, { backgroundColor: item.active !== false ? '#4cd964' : '#666' }]} />
        </View>
        <Text style={styles.cardSubtitle}>Radius: {item.radius}m</Text>
      </View>
      <Switch 
        value={item.active !== false} 
        onValueChange={() => {}} 
      />
      <TouchableOpacity onPress={() => handleDelete(item._id || item.id)} style={{ marginLeft: 16 }}>
        <MaterialIcons name="delete" size={24} color="#ff3b30" />
      </TouchableOpacity>
    </View>
  );

  return (
    <ScrollView style={styles.container}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Geofences</Text>
        <TouchableOpacity style={styles.addButton} onPress={() => setModalVisible(true)}>
          <Text style={styles.addButtonText}>+ New Zone</Text>
        </TouchableOpacity>
      </View>

      {geofences.length === 0 ? (
        <Text style={styles.emptyText}>No active geofences</Text>
      ) : (
        <FlatList
          data={geofences}
          keyExtractor={item => item._id || item.id}
          renderItem={renderGeofence}
          scrollEnabled={false}
        />
      )}

      <Text style={[styles.sectionTitle, { marginTop: 32 }]}>🔒 Location Privacy</Text>
      
      <View style={styles.card}>
        <View style={styles.settingRow}>
          <View>
            <Text style={styles.settingTitle}>Ghost Mode</Text>
            <Text style={styles.settingSubtitle}>You are invisible on the map.</Text>
          </View>
          <Switch 
            value={ghostMode} 
            onValueChange={val => {
              setGhostMode(val);
              updatePrivacy('ghostMode', val);
            }} 
          />
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.settingRow}>
          <View>
            <Text style={styles.settingTitle}>Fuzzy Location</Text>
            <Text style={styles.settingSubtitle}>Broadcast approximate location</Text>
          </View>
          <Switch 
            value={fuzzyLocation} 
            onValueChange={val => {
              setFuzzyLocation(val);
              updatePrivacy('fuzzyLocation', val);
            }} 
          />
        </View>
        {fuzzyLocation && (
          <View style={styles.presetButtons}>
             {[100, 500, 1000, 5000].map(r => (
               <TouchableOpacity 
                  key={r} 
                  style={[styles.presetButton, fuzzyRadius === r && styles.presetActive]}
                  onPress={() => {
                    setFuzzyRadius(r);
                    updatePrivacy('fuzzyRadius', r);
                  }}
               >
                 <Text style={styles.presetText}>{r >= 1000 ? `${r/1000}km` : `${r}m`}</Text>
               </TouchableOpacity>
             ))}
          </View>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.settingTitle}>Visibility</Text>
        <View style={styles.segmentedControl}>
          {['Everyone', 'Friends Only', 'Nobody'].map(opt => (
            <TouchableOpacity 
              key={opt}
              style={[styles.segment, visibility === opt && styles.segmentActive]}
              onPress={() => {
                setVisibility(opt);
                updatePrivacy('visibility', opt);
              }}
            >
              <Text style={styles.segmentText}>{opt}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <TouchableOpacity style={styles.dangerButton} onPress={clearHistory}>
        <Text style={styles.dangerButtonText}>Clear History</Text>
      </TouchableOpacity>
      
      <View style={{ height: 40 }} />

      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modalContent}>
            <Text style={styles.modalTitle}>Create Geofence</Text>
            
            <Text style={styles.label}>Zone Name</Text>
            <TextInput 
              style={styles.input} 
              placeholder="Home, Office, etc." 
              placeholderTextColor="#888"
              value={name}
              onChangeText={setName}
            />

            <Text style={styles.label}>Radius</Text>
            <View style={styles.presetButtons}>
              {[100, 500, 1000, 5000, 10000].map(r => (
                <TouchableOpacity 
                  key={r}
                  style={[styles.presetButton, radius === r && styles.presetActive]}
                  onPress={() => setRadius(r)}
                >
                  <Text style={styles.presetText}>{r >= 1000 ? `${r/1000}km` : `${r}m`}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Center Point</Text>
            <TouchableOpacity style={styles.actionButton} onPress={useCurrentLocation}>
              <Text style={styles.actionButtonText}>Use Current Location</Text>
            </TouchableOpacity>
            
            <View style={styles.row}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <TextInput style={styles.input} placeholder="Latitude" placeholderTextColor="#888" value={lat} onChangeText={setLat} keyboardType="numeric" />
              </View>
              <View style={{ flex: 1, marginLeft: 8 }}>
                <TextInput style={styles.input} placeholder="Longitude" placeholderTextColor="#888" value={lng} onChangeText={setLng} keyboardType="numeric" />
              </View>
            </View>

            <Text style={styles.label}>Notifications</Text>
            <View style={styles.settingRow}>
              <Text style={styles.settingTitle}>Notify on Enter</Text>
              <Switch value={notifyOnEnter} onValueChange={setNotifyOnEnter} />
            </View>
            {notifyOnEnter && (
              <TextInput style={styles.input} placeholder="Welcome!" placeholderTextColor="#888" value={enterMessage} onChangeText={setEnterMessage} />
            )}

            <View style={styles.settingRow}>
              <Text style={styles.settingTitle}>Notify on Exit</Text>
              <Switch value={notifyOnExit} onValueChange={setNotifyOnExit} />
            </View>
            {notifyOnExit && (
              <TextInput style={styles.input} placeholder="Goodbye!" placeholderTextColor="#888" value={exitMessage} onChangeText={setExitMessage} />
            )}

            <TouchableOpacity style={styles.primaryButton} onPress={handleCreate} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Create Zone</Text>}
            </TouchableOpacity>
            
            <TouchableOpacity style={styles.cancelButton} onPress={() => setModalVisible(false)}>
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>
            <View style={{ height: 40 }} />
          </ScrollView>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
    padding: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 16,
  },
  addButton: {
    backgroundColor: '#0d59f2',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  addButtonText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  card: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#fff',
    marginRight: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  cardSubtitle: {
    fontSize: 14,
    color: '#888',
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 8,
  },
  settingTitle: {
    fontSize: 16,
    color: '#fff',
    fontWeight: '500',
  },
  settingSubtitle: {
    fontSize: 12,
    color: '#ff9500',
    marginTop: 4,
  },
  segmentedControl: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 8,
    marginTop: 12,
  },
  segment: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  segmentActive: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 8,
  },
  segmentText: {
    color: '#fff',
    fontSize: 12,
  },
  dangerButton: {
    backgroundColor: 'rgba(255,59,48,0.2)',
    padding: 16,
    borderRadius: 16,
    alignItems: 'center',
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#ff3b30',
  },
  dangerButtonText: {
    color: '#ff3b30',
    fontWeight: 'bold',
    fontSize: 16,
  },
  emptyText: {
    color: '#888',
    textAlign: 'center',
    marginVertical: 20,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.9)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#111',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: '90%',
  },
  modalTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 24,
  },
  label: {
    fontSize: 16,
    color: '#fff',
    marginTop: 16,
    marginBottom: 8,
    fontWeight: '500',
  },
  input: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    color: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  presetButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginVertical: 8,
  },
  presetButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  presetActive: {
    backgroundColor: '#0d59f2',
  },
  presetText: {
    color: '#fff',
  },
  actionButton: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    padding: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 12,
  },
  actionButtonText: {
    color: '#fff',
  },
  row: {
    flexDirection: 'row',
  },
  primaryButton: {
    backgroundColor: '#0d59f2',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 24,
  },
  primaryButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  cancelButton: {
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  cancelButtonText: {
    color: '#888',
    fontSize: 16,
  },
});
