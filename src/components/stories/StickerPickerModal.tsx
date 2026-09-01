import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, FlatList, TextInput, ActivityIndicator, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

// Using a standard public/demo API key for Giphy if not set in env
const GIPHY_API_KEY = process.env.EXPO_PUBLIC_GIPHY_API_KEY || 'YOUR_GIPHY_API_KEY_HERE';
const GIPHY_API_URL = 'https://api.giphy.com/v1/stickers';

interface StickerPickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (stickerUrl: string) => void;
}

export default function StickerPickerModal({ visible, onClose, onSelect }: StickerPickerModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [stickers, setStickers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (visible && GIPHY_API_KEY !== 'YOUR_GIPHY_API_KEY_HERE') {
      loadTrendingStickers();
    }
  }, [visible]);

  const loadTrendingStickers = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${GIPHY_API_URL}/trending?api_key=${GIPHY_API_KEY}&limit=20&rating=g`);
      const data = await response.json();
      setStickers(data.data || []);
    } catch (err) {
      console.error('Error loading trending stickers:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) {
      loadTrendingStickers();
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(`${GIPHY_API_URL}/search?api_key=${GIPHY_API_KEY}&q=${encodeURIComponent(searchQuery)}&limit=20&rating=g`);
      const data = await response.json();
      setStickers(data.data || []);
    } catch (err) {
      console.error('Error searching stickers:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.modalBg}>
        <View style={styles.modalContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Stickers</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={28} color="#fff" />
            </TouchableOpacity>
          </View>

          {GIPHY_API_KEY === 'YOUR_GIPHY_API_KEY_HERE' ? (
            <View style={{ padding: 20 }}>
              <Text style={{ color: '#ff4444', textAlign: 'center' }}>
                Giphy API Key is missing. Please set EXPO_PUBLIC_GIPHY_API_KEY in your .env
              </Text>
            </View>
          ) : (
            <>
              <View style={styles.searchContainer}>
                <Ionicons name="search" size={20} color="#888" style={{ marginRight: 10 }} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search Stickers..."
                  placeholderTextColor="#888"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  onSubmitEditing={handleSearch}
                  returnKeyType="search"
                />
              </View>

              {loading ? (
                <ActivityIndicator size="large" color="#0d59f2" style={{ marginTop: 50 }} />
              ) : (
                <FlatList
                  data={stickers}
                  keyExtractor={(item) => item.id}
                  numColumns={3}
                  contentContainerStyle={{ padding: 10 }}
                  renderItem={({ item }) => (
                    <TouchableOpacity 
                      style={styles.stickerItem}
                      onPress={() => onSelect(item.images.fixed_height.url)}
                    >
                      <Image 
                        source={{ uri: item.images.fixed_height.url }} 
                        style={styles.stickerImage} 
                        resizeMode="contain"
                      />
                    </TouchableOpacity>
                  )}
                />
              )}
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#1e293b',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    height: '80%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  title: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0f172a',
    margin: 20,
    marginTop: 0,
    paddingHorizontal: 15,
    borderRadius: 10,
    height: 40,
  },
  searchInput: {
    flex: 1,
    color: '#fff',
  },
  stickerItem: {
    flex: 1,
    margin: 5,
    height: 120,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickerImage: {
    width: '100%',
    height: '100%',
  },
});
