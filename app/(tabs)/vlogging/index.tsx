import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, Dimensions, Platform, Alert } from 'react-native';
import { Camera, CameraType } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { uploadMedia } from '../../../src/core/api/uploadMedia';

export default function VloggingScreen() {
  const router = useRouter();
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [type, setType] = useState(CameraType.front);
  const [activeFilter, setActiveFilter] = useState('none');
  const cameraRef = useRef<Camera>(null);

  useEffect(() => {
    (async () => {
      const { status } = await Camera.requestCameraPermissionsAsync();
      setHasPermission(status === 'granted');
    })();
  }, []);

  const FILTERS = [
    { id: 'none', label: 'Normal', color: 'transparent' },
    { id: 'warm', label: 'Warm', color: 'rgba(255, 165, 0, 0.2)' },
    { id: 'cool', label: 'Cool', color: 'rgba(0, 191, 255, 0.2)' },
    { id: 'bw', label: 'B&W', color: 'rgba(255, 255, 255, 0.5)' }, // Mock B&W by reducing contrast via overlay
    { id: 'cyber', label: 'Cyberpunk', color: 'rgba(255, 0, 255, 0.2)' },
  ];

  const toggleCameraType = () => {
    setType(current => (current === CameraType.back ? CameraType.front : CameraType.back));
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      allowsEditing: true,
      quality: 1,
    });

    if (!result.canceled) {
      // Proceed to preview/upload screen (mock for now)
      console.log('Selected image:', result.assets[0].uri);
      try {
        await uploadMedia(result.assets[0].uri);
        Alert.alert('Success', 'Media uploaded successfully!');
      } catch (e: any) {
        Alert.alert('Error', e.message || 'Upload failed');
      }
    }
  };

  const takePicture = async () => {
    if (cameraRef.current) {
      try {
        const photo = await cameraRef.current.takePictureAsync();
        console.log('Photo taken:', photo.uri);
        try {
          await uploadMedia(photo.uri);
          Alert.alert('Success', 'Photo uploaded successfully!');
        } catch (uploadError: any) {
          Alert.alert('Error', uploadError.message || 'Upload failed');
        }
      } catch (e) {
        console.error(e);
      }
    }
  };

  if (hasPermission === null) return <View style={s.container} />;
  if (hasPermission === false) return <Text style={{ color: 'white' }}>No access to camera</Text>;

  const currentFilterColor = FILTERS.find(f => f.id === activeFilter)?.color || 'transparent';

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.iconButton}>
          <MaterialIcons name="close" size={28} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Create Story</Text>
        <TouchableOpacity style={s.iconButton}>
          <MaterialIcons name="settings" size={24} color="#fff" />
        </TouchableOpacity>
      </View>

      <View style={s.cameraContainer}>
        <Camera style={s.camera} type={type} ref={cameraRef}>
          {/* Apply CSS filter mock overlay */}
          <View style={[s.filterOverlay, { backgroundColor: currentFilterColor }]} />
        </Camera>
      </View>

      <View style={s.bottomControls}>
        {/* Filters Carousel */}
        <View style={s.filtersContainer}>
          {FILTERS.map(f => (
            <TouchableOpacity 
              key={f.id} 
              onPress={() => setActiveFilter(f.id)}
              style={[
                s.filterCircle, 
                activeFilter === f.id && s.filterCircleActive,
                { backgroundColor: f.color === 'transparent' ? '#333' : f.color }
              ]}
            >
              <Text style={s.filterLabel}>{f.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Capture Controls */}
        <View style={s.actionRow}>
          <TouchableOpacity onPress={pickImage} style={s.secondaryBtn}>
            <MaterialIcons name="photo-library" size={28} color="#fff" />
          </TouchableOpacity>

          <TouchableOpacity onPress={takePicture} style={s.captureBtnOuter}>
            <View style={s.captureBtnInner} />
          </TouchableOpacity>

          <TouchableOpacity onPress={toggleCameraType} style={s.secondaryBtn}>
            <MaterialIcons name="flip-camera-ios" size={28} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: Platform.OS === 'android' ? 40 : 10,
    paddingBottom: 20, zIndex: 10,
  },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  iconButton: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center', alignItems: 'center'
  },
  cameraContainer: {
    flex: 1, borderRadius: 30, overflow: 'hidden', marginHorizontal: 10,
  },
  camera: { flex: 1 },
  filterOverlay: { ...StyleSheet.absoluteFillObject },
  bottomControls: {
    paddingVertical: 20, paddingHorizontal: 20, gap: 20,
  },
  filtersContainer: {
    flexDirection: 'row', justifyContent: 'center', gap: 15, paddingVertical: 10,
  },
  filterCircle: {
    width: 50, height: 50, borderRadius: 25, justifyContent: 'center', alignItems: 'center',
    borderWidth: 2, borderColor: 'transparent', backgroundColor: 'rgba(255,255,255,0.1)'
  },
  filterCircleActive: {
    borderColor: '#fff', transform: [{ scale: 1.1 }]
  },
  filterLabel: {
    color: '#fff', fontSize: 10, fontWeight: 'bold', textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 2, textShadowOffset: { width: 1, height: 1 }
  },
  actionRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20,
  },
  captureBtnOuter: {
    width: 80, height: 80, borderRadius: 40, borderWidth: 4, borderColor: '#fff',
    justifyContent: 'center', alignItems: 'center',
  },
  captureBtnInner: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: '#fff',
  },
  secondaryBtn: {
    width: 50, height: 50, borderRadius: 25, backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center', alignItems: 'center',
  },
});
