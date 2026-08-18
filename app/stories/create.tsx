import React, { useState, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, Dimensions, Image, Alert } from 'react-native';
import { CameraView, Camera } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { MaterialIcons, Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import DraggableText from '../../src/components/stories/DraggableText';
import { axiosClient } from '../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../src/core/api/endpoints';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

const { width, height } = Dimensions.get('window');

interface TextItem {
  id: string;
  text: string;
  x: number;
  y: number;
  color: string;
  fontSize: number;
}

export default function CreateStoryScreen() {
  const router = useRouter();
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [type, setType] = useState<'front' | 'back'>('front');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [texts, setTexts] = useState<TextItem[]>([]);
  const [isPosting, setIsPosting] = useState(false);
  const cameraRef = useRef<CameraView>(null);

  React.useEffect(() => {
    (async () => {
      const { status } = await Camera.requestCameraPermissionsAsync();
      setHasPermission(status === 'granted');
    })();
  }, []);

  const takePicture = async () => {
    if (cameraRef.current) {
      try {
        const photo = await cameraRef.current.takePictureAsync();
        if (photo?.uri) setPhotoUri(photo.uri);
      } catch (e: any) {
        Alert.alert('Error', e.message);
      }
    }
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 1,
    });

    if (!result.canceled && result.assets[0]?.uri) {
      setPhotoUri(result.assets[0].uri);
    }
  };

  const addText = () => {
    const newText: TextItem = {
      id: Math.random().toString(),
      text: '',
      x: width / 2 - 50,
      y: height / 2 - 50,
      color: '#ffffff',
      fontSize: 24,
    };
    setTexts([...texts, newText]);
  };

  const handleTextUpdate = (id: string, text: string, x: number, y: number) => {
    setTexts(prev => prev.map(t => (t.id === id ? { ...t, text, x, y } : t)));
  };

  const postStory = async () => {
    if (!photoUri) return;
    setIsPosting(true);
    try {
      const formData = new FormData();
      const filename = photoUri.split('/').pop() || 'story.jpg';
      const match = /\.(\w+)$/.exec(filename);
      const fileType = match ? `image/${match[1]}` : `image`;

      formData.append('media', {
        uri: photoUri,
        name: filename,
        type: fileType,
      } as any);

      // Map texts to the format the web backend expects (usually JSON string)
      const textsPayload = texts.map(t => ({
        content: t.text,
        position: { x: t.x, y: t.y },
        style: { color: t.color, fontSize: t.fontSize }
      }));
      formData.append('texts', JSON.stringify(textsPayload));
      formData.append('privacy', 'public'); // Default
      formData.append('type', 'image');

      await axiosClient.post(ENDPOINTS.STORIES?.CREATE || '/stories', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      
      Alert.alert('Success', 'Story posted!');
      router.back();
    } catch (e: any) {
      console.error(e);
      Alert.alert('Error', e.message || 'Failed to post story');
    } finally {
      setIsPosting(false);
    }
  };

  if (hasPermission === null) return <View style={styles.container} />;
  if (hasPermission === false) return <Text style={{ color: '#fff' }}>No access to camera</Text>;

  return (
    <GestureHandlerRootView style={styles.container}>
      <SafeAreaView style={styles.container}>
        {!photoUri ? (
          <View style={styles.cameraContainer}>
            <CameraView style={styles.camera} facing={type} ref={cameraRef}>
              <View style={styles.cameraOverlay}>
                <TouchableOpacity style={styles.closeBtn} onPress={() => router.back()}>
                  <Ionicons name="close" size={32} color="#fff" />
                </TouchableOpacity>

                <TouchableOpacity 
                  style={styles.flipBtn} 
                  onPress={() => setType(type === 'back' ? 'front' : 'back')}
                >
                  <MaterialIcons name="flip-camera-ios" size={32} color="#fff" />
                </TouchableOpacity>

                <View style={styles.bottomControls}>
                  <TouchableOpacity style={styles.galleryBtn} onPress={pickImage}>
                    <Ionicons name="images" size={28} color="#fff" />
                  </TouchableOpacity>

                  <TouchableOpacity style={styles.captureBtnOuter} onPress={takePicture}>
                    <View style={styles.captureBtnInner} />
                  </TouchableOpacity>
                  
                  <View style={{ width: 44 }} /> 
                </View>
              </View>
            </CameraView>
          </View>
        ) : (
          <View style={styles.previewContainer}>
            <Image source={{ uri: photoUri }} style={styles.previewImage} />
            
            <TouchableOpacity style={styles.closeBtn} onPress={() => setPhotoUri(null)}>
              <Ionicons name="arrow-back" size={32} color="#fff" />
            </TouchableOpacity>

            <TouchableOpacity style={styles.addTextBtn} onPress={addText}>
              <MaterialIcons name="text-fields" size={32} color="#fff" />
            </TouchableOpacity>

            {texts.map(t => (
              <DraggableText
                key={t.id}
                id={t.id}
                initialText={t.text}
                color={t.color}
                fontSize={t.fontSize}
                onUpdate={handleTextUpdate}
              />
            ))}

            <TouchableOpacity 
              style={[styles.postBtn, isPosting && { opacity: 0.7 }]} 
              onPress={postStory}
              disabled={isPosting}
            >
              <Text style={styles.postBtnText}>{isPosting ? 'Posting...' : 'Share Story'}</Text>
              <Ionicons name="send" size={20} color="#fff" />
            </TouchableOpacity>
          </View>
        )}
      </SafeAreaView>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  cameraContainer: {
    flex: 1,
    borderRadius: 20,
    overflow: 'hidden',
  },
  camera: {
    flex: 1,
  },
  cameraOverlay: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'space-between',
  },
  closeBtn: {
    position: 'absolute',
    top: 20,
    left: 20,
    zIndex: 10,
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 10,
  },
  flipBtn: {
    position: 'absolute',
    top: 20,
    right: 20,
    zIndex: 10,
  },
  bottomControls: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    marginBottom: 40,
    paddingHorizontal: 20,
  },
  captureBtnOuter: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 4,
    borderColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  captureBtnInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#fff',
  },
  galleryBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewContainer: {
    flex: 1,
    backgroundColor: '#000',
  },
  previewImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  addTextBtn: {
    position: 'absolute',
    top: 20,
    right: 20,
    zIndex: 10,
  },
  postBtn: {
    position: 'absolute',
    bottom: 40,
    right: 20,
    backgroundColor: '#0ea5e9',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 10,
  },
  postBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  }
});
