import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, Dimensions, Platform } from 'react-native';
import { CameraView, Camera } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { uploadMedia } from '../../../src/core/api/uploadMedia';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';
import { useToast } from '../../../src/context/ToastContext';
import { useDispatch } from 'react-redux';
import { fetchVlogs } from '../../../src/features/post/vlogSlice';

export default function VloggingScreen() {
  const router = useRouter();
  const dispatch = useDispatch();
  const { showSuccess, showError } = useToast();
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [type, setType] = useState<'front' | 'back'>('front');
  const [activeFilter, setActiveFilter] = useState('none');
  const [isRecording, setIsRecording] = useState(false);
  const cameraRef = useRef<CameraView>(null);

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
    setType(current => (current === 'back' ? 'front' : 'back'));
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      allowsEditing: true,
      quality: 1,
    });

    if (!result.canceled) {
      console.log('Selected media:', result.assets[0].uri);
      try {
        const uploadRes = await uploadMedia(result.assets[0].uri);
        const videoUrl = uploadRes?.data?.url || uploadRes?.fileUrl || uploadRes?.url || uploadRes?.filePath || String(uploadRes);
        await axiosClient.post(ENDPOINTS.VLOGS.CREATE, {
          title: 'My New Vlog',
          videoUrl,
          description: 'My new vlog!',
        });
        dispatch(fetchVlogs() as any);
        showSuccess('Vlog uploaded successfully!');
      } catch (e: any) {
        showError(e.message || 'Upload failed');
      }
    }
  };

  const toggleRecording = async () => {
    if (cameraRef.current) {
      if (isRecording) {
        setIsRecording(false);
        cameraRef.current.stopRecording();
      } else {
        try {
          setIsRecording(true);
          const video = await cameraRef.current.recordAsync();
          if (video) {
            console.log('Video taken:', video.uri);
            const uploadRes = await uploadMedia(video.uri);
            // Extract the URL string from the upload response — uploadRes is an object
            const videoUrl = uploadRes?.data?.url || uploadRes?.fileUrl || uploadRes?.url || uploadRes?.filePath || String(uploadRes);
            await axiosClient.post(ENDPOINTS.VLOGS.CREATE, {
              title: 'My New Vlog',
              videoUrl,
              description: 'My new vlog!'
            });
            dispatch(fetchVlogs() as any);
            showSuccess('Vlog uploaded successfully!');
          }
        } catch (e: any) {
          showError(e.message || 'Recording failed');
        } finally {
          // Always reset recording state whether success or failure
          setIsRecording(false);
        }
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
        <CameraView style={s.camera} facing={type} ref={cameraRef} mode="video">
          {/* Apply CSS filter mock overlay */}
          <View style={[s.filterOverlay, { backgroundColor: currentFilterColor }]} />
        </CameraView>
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

          <TouchableOpacity onPress={toggleRecording} style={[s.captureBtnOuter, isRecording && { borderColor: 'red' }]}>
            <View style={[s.captureBtnInner, isRecording && { backgroundColor: 'red' }]} />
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
