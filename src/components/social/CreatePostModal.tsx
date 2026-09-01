import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Image, ActivityIndicator, StyleSheet, Modal, SafeAreaView, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useDispatch } from 'react-redux';
import { createPost } from '../../features/post/postSlice';
import { uploadMedia } from '../../core/api/uploadMedia';

interface CreatePostModalProps {
  visible: boolean;
  onClose: () => void;
}

export default function CreatePostModal({ visible, onClose }: CreatePostModalProps) {
  const dispatch = useDispatch<any>();
  const [content, setContent] = useState('');
  const [mediaUri, setMediaUri] = useState<string | null>(null);
  const [isPosting, setIsPosting] = useState(false);

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission Denied', 'We need access to your camera roll.');
      return;
    }

    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
    });

    if (!result.canceled && result.assets && result.assets.length > 0) {
      setMediaUri(result.assets[0].uri);
    }
  };

  const handlePost = async () => {
    if (!content.trim() && !mediaUri) {
      Alert.alert('Empty Post', 'Please add some text or an image before posting.');
      return;
    }

    setIsPosting(true);
    try {
      let uploadedMediaUrl = null;
      if (mediaUri) {
        const response = await uploadMedia(mediaUri);
        uploadedMediaUrl = response.fileUrl || response.url || response.filePath || response;
      }

      await dispatch(createPost({
        content: content.trim(),
        mediaUrl: uploadedMediaUrl
      })).unwrap();

      setContent('');
      setMediaUri(null);
      onClose();
    } catch (e: any) {
      Alert.alert('Error', e?.message || e || 'Failed to post');
    } finally {
      setIsPosting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <View style={styles.header}>
            <TouchableOpacity onPress={onClose} disabled={isPosting}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.headerTitle}>New Post</Text>
            <TouchableOpacity 
              style={[styles.postBtn, (!content.trim() && !mediaUri) && styles.postBtnDisabled]} 
              onPress={handlePost}
              disabled={isPosting || (!content.trim() && !mediaUri)}
            >
              {isPosting ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.postText}>Post</Text>}
            </TouchableOpacity>
          </View>

          <View style={styles.contentArea}>
            <TextInput
              style={styles.input}
              placeholder="What's on your mind?"
              placeholderTextColor="#64748b"
              multiline
              autoFocus
              value={content}
              onChangeText={setContent}
            />
            {mediaUri && (
              <View style={styles.mediaPreviewContainer}>
                <Image source={{ uri: mediaUri }} style={styles.mediaPreview} />
                <TouchableOpacity style={styles.removeMediaBtn} onPress={() => setMediaUri(null)}>
                  <MaterialIcons name="close" size={20} color="#fff" />
                </TouchableOpacity>
              </View>
            )}
          </View>

          <View style={styles.toolbar}>
            <TouchableOpacity style={styles.toolbarBtn} onPress={pickImage}>
              <Feather name="image" size={24} color="#3b82f6" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.toolbarBtn}>
              <Feather name="camera" size={24} color="#3b82f6" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.toolbarBtn}>
              <Feather name="map-pin" size={24} color="#3b82f6" />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  cancelText: { color: '#94a3b8', fontSize: 16 },
  headerTitle: { color: '#fff', fontSize: 16, fontWeight: '600' },
  postBtn: { backgroundColor: '#3b82f6', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
  postBtnDisabled: { backgroundColor: '#1e293b' },
  postText: { color: '#fff', fontWeight: 'bold' },
  contentArea: { flex: 1, padding: 16 },
  input: { color: '#fff', fontSize: 18, minHeight: 100 },
  mediaPreviewContainer: { marginTop: 16, position: 'relative' },
  mediaPreview: { width: '100%', height: 250, borderRadius: 12, resizeMode: 'cover' },
  removeMediaBtn: { position: 'absolute', top: 8, right: 8, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 12, padding: 4 },
  toolbar: { flexDirection: 'row', padding: 16, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)', gap: 20 },
  toolbarBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(59, 130, 246, 0.1)', justifyContent: 'center', alignItems: 'center' }
});
