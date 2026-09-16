import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Image } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';
import { uploadMedia } from '../../core/api/uploadMedia';
import { useTheme } from '../../hooks/useTheme';
import { useToast } from '../../context/ToastContext';

export default function StoriesScreen() {
  const { isDark, colors } = useTheme();
  const { showSuccess, showError } = useToast();
  const [isUploading, setIsUploading] = useState(false);
  const [mediaUri, setMediaUri] = useState<string | null>(null);

  const pickMedia = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      showError('Permission Denied: We need access to your camera roll.');
      return;
    }

    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      quality: 0.8,
    });

    if (!result.canceled && result.assets && result.assets.length > 0) {
      setMediaUri(result.assets[0].uri);
    }
  };

  const uploadStory = async () => {
    if (!mediaUri) return;
    setIsUploading(true);
    try {
      const response = await uploadMedia(mediaUri);
      const mediaUrl = response.fileUrl || response.url || response.filePath || response;
      
      const type = mediaUri.toLowerCase().endsWith('.mp4') || mediaUri.toLowerCase().endsWith('.mov') ? 'video' : 'image';

      await axiosClient.post(ENDPOINTS.STORIES.CREATE, {
        mediaUrl,
        type,
      });

      showSuccess('Story uploaded successfully!');
      setMediaUri(null);
    } catch (e: any) {
      showError(e?.message || e || 'Failed to upload story');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      {mediaUri ? (
        <View style={styles.previewContainer}>
          <Image source={{ uri: mediaUri }} style={styles.previewImage} />
          <View style={styles.actions}>
             <TouchableOpacity style={styles.cancelBtn} onPress={() => setMediaUri(null)} disabled={isUploading}>
               <Text style={styles.btnText}>Cancel</Text>
             </TouchableOpacity>
             <TouchableOpacity style={styles.uploadBtn} onPress={uploadStory} disabled={isUploading}>
               {isUploading ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.btnText}>Upload Story</Text>}
             </TouchableOpacity>
          </View>
        </View>
      ) : (
        <TouchableOpacity style={[styles.pickBtn, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]} onPress={pickMedia}>
          <MaterialIcons name="add-a-photo" size={48} color="#3b82f6" />
          <Text style={[styles.pickText, { color: colors.textPrimary }]}>Add to Story</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#020617',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pickBtn: {
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#0f172a',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  pickText: {
    color: '#fff',
    marginTop: 12,
    fontSize: 16,
    fontWeight: 'bold',
  },
  previewContainer: {
    width: '100%',
    height: '100%',
    padding: 24,
    justifyContent: 'center',
  },
  previewImage: {
    width: '100%',
    height: 400,
    borderRadius: 16,
    resizeMode: 'cover',
    marginBottom: 24,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cancelBtn: {
    flex: 1,
    padding: 16,
    backgroundColor: '#ef4444',
    borderRadius: 12,
    alignItems: 'center',
    marginRight: 8,
  },
  uploadBtn: {
    flex: 1,
    padding: 16,
    backgroundColor: '#3b82f6',
    borderRadius: 12,
    alignItems: 'center',
    marginLeft: 8,
  },
  btnText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  }
});
