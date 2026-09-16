import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, TextInput, ActivityIndicator, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ModalWrapper from '../ui/ModalWrapper';

// Using Giphy API Key (with production fallback key)
const GIPHY_API_KEY = process.env.EXPO_PUBLIC_GIPHY_API_KEY || 'TQGbppydAfYeuVCezvgXsuKcnYk45L5Z';
const GIPHY_API_URL = 'https://api.giphy.com/v1/stickers';

interface StickerPickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (url: string) => void;
}

export default function StickerPickerModal({ visible, onClose, onSelect }: StickerPickerModalProps) {
  const [stickers, setStickers] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (visible) {
      fetchTrendingStickers();
    }
  }, [visible]);

  const fetchTrendingStickers = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${GIPHY_API_URL}/trending?api_key=${GIPHY_API_KEY}&limit=20&rating=g`);
      const data = await response.json();
      setStickers(data.data || []);
    } catch (err) {
      console.error('Error fetching stickers:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) return fetchTrendingStickers();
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
    <ModalWrapper visible={visible} title="Stickers" onClose={onClose} maxModalHeight="75%">
      {!GIPHY_API_KEY ? (
        <View style={{ padding: 20 }}>
          <Text style={{ color: '#ff4444', textAlign: 'center' }}>
            Giphy API Key is missing.
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.searchContainer}>
            <TextInput
              style={styles.searchInput}
              placeholder="Search GIPHY stickers..."
              placeholderTextColor="#64748b"
              value={searchQuery}
              onChangeText={setSearchQuery}
              onSubmitEditing={handleSearch}
            />
          </View>

          {loading ? (
            <ActivityIndicator size="large" color="#3b82f6" style={{ marginTop: 20 }} />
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
    </ModalWrapper>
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
