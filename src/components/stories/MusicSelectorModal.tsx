import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, FlatList, TextInput, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { searchTracks, getPopularTracks } from '../../core/api/jamendoService';
import { Audio } from 'expo-av';

interface MusicSelectorModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (songName: string, trackUrl?: string) => void;
}

export default function MusicSelectorModal({ visible, onClose, onSelect }: MusicSelectorModalProps) {
  const [tracks, setTracks] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [playingId, setPlayingId] = useState<string | null>(null);
  
  const soundRef = useRef<Audio.Sound | null>(null);

  useEffect(() => {
    if (visible) {
      loadPopularTracks();
    } else {
      stopAudio();
    }
    return () => { stopAudio(); };
  }, [visible]);

  const loadPopularTracks = async () => {
    setLoading(true);
    const result = await getPopularTracks(20);
    if (result.success) setTracks(result.tracks);
    setLoading(false);
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) {
      loadPopularTracks();
      return;
    }
    setLoading(true);
    const result = await searchTracks(searchQuery, 20);
    if (result.success) setTracks(result.tracks);
    setLoading(false);
  };

  const stopAudio = async () => {
    if (soundRef.current) {
      await soundRef.current.unloadAsync();
      soundRef.current = null;
    }
    setPlayingId(null);
  };

  const togglePlay = async (track: any) => {
    if (playingId === track.id) {
      await stopAudio();
      return;
    }
    
    await stopAudio();
    
    if (track.audio) {
      try {
        const { sound } = await Audio.Sound.createAsync(
          { uri: track.audio },
          { shouldPlay: true }
        );
        soundRef.current = sound;
        setPlayingId(track.id);
        
        sound.setOnPlaybackStatusUpdate((status) => {
          if (status.isLoaded && status.didJustFinish) {
            setPlayingId(null);
          }
        });
      } catch (err) {
        console.error('Audio play error:', err);
      }
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.modalBg}>
        <View style={styles.modalContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Music</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={28} color="#fff" />
            </TouchableOpacity>
          </View>

          <View style={styles.searchContainer}>
            <Ionicons name="search" size={20} color="#888" style={{ marginRight: 10 }} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search music..."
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
              data={tracks}
              keyExtractor={(item) => item.id.toString()}
              renderItem={({ item }) => (
                <View style={styles.trackItem}>
                  <TouchableOpacity onPress={() => togglePlay(item)} style={styles.playBtn}>
                    <Ionicons name={playingId === item.id ? "pause-circle" : "play-circle"} size={40} color="#0d59f2" />
                  </TouchableOpacity>
                  <View style={styles.trackInfo}>
                    <Text style={styles.trackName} numberOfLines={1}>{item.name}</Text>
                    <Text style={styles.trackArtist}>{item.artist_name}</Text>
                  </View>
                  <TouchableOpacity 
                    style={styles.addBtn}
                    onPress={() => {
                      stopAudio();
                      onSelect(`${item.name} - ${item.artist_name}`, item.audio);
                    }}
                  >
                    <Text style={styles.addBtnText}>Add</Text>
                  </TouchableOpacity>
                </View>
              )}
            />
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
    paddingHorizontal: 15,
    borderRadius: 10,
    height: 40,
  },
  searchInput: {
    flex: 1,
    color: '#fff',
  },
  trackItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  playBtn: {
    marginRight: 15,
  },
  trackInfo: {
    flex: 1,
  },
  trackName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  trackArtist: {
    color: '#aaa',
    fontSize: 14,
    marginTop: 4,
  },
  addBtn: {
    backgroundColor: '#0d59f2',
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 20,
  },
  addBtnText: {
    color: '#fff',
    fontWeight: 'bold',
  }
});
