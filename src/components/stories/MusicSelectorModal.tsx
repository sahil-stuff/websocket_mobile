import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, TextInput, ActivityIndicator, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import ModalWrapper from '../ui/ModalWrapper';

interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  coverUrl: string;
  audioUrl: string;
  duration: number;
}

const MOCK_MUSIC: MusicTrack[] = [
  {
    id: '1',
    title: 'Upbeat Summer',
    artist: 'SoundHelix',
    coverUrl: 'https://picsum.photos/200?random=1',
    audioUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
    duration: 30,
  },
  {
    id: '2',
    title: 'Electronic Vibes',
    artist: 'SoundHelix',
    coverUrl: 'https://picsum.photos/200?random=2',
    audioUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3',
    duration: 30,
  },
  {
    id: '3',
    title: 'Acoustic Breeze',
    artist: 'SoundHelix',
    coverUrl: 'https://picsum.photos/200?random=3',
    audioUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3',
    duration: 30,
  },
];

interface MusicSelectorModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (track: MusicTrack) => void;
}

export default function MusicSelectorModal({ visible, onClose, onSelect }: MusicSelectorModalProps) {
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);

  useEffect(() => {
    if (visible) {
      fetchTrendingMusic();
    } else {
      stopAudio();
    }
  }, [visible]);

  const stopAudio = async () => {
    if (soundRef.current) {
      await soundRef.current.unloadAsync();
      soundRef.current = null;
      setPlayingId(null);
    }
  };

  const fetchTrendingMusic = async () => {
    setLoading(true);
    setTimeout(() => {
      setTracks(MOCK_MUSIC);
      setLoading(false);
    }, 500);
  };

  const handlePreview = async (track: MusicTrack) => {
    if (playingId === track.id) {
      await stopAudio();
    } else {
      await stopAudio();
      try {
        const { sound } = await Audio.Sound.createAsync({ uri: track.audioUrl }, { shouldPlay: true });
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

  const filteredTracks = tracks.filter(
    t => t.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
         t.artist.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <ModalWrapper visible={visible} title="Music" onClose={onClose} maxModalHeight="80%">
      <View style={styles.searchContainer}>
        <Ionicons name="search" size={20} color="#888" style={{ marginRight: 10 }} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search music..."
          placeholderTextColor="#888"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#3b82f6" style={{ marginTop: 50 }} />
      ) : (
        <FlatList
          data={filteredTracks}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <View style={styles.trackItem}>
              <TouchableOpacity onPress={() => handlePreview(item)} style={styles.coverContainer}>
                <Image source={{ uri: item.coverUrl }} style={styles.coverImage} />
                <View style={styles.playOverlay}>
                  <Ionicons 
                    name={playingId === item.id ? "pause" : "play"} 
                    size={20} 
                    color="#fff" 
                  />
                </View>
              </TouchableOpacity>

              <View style={styles.trackInfo}>
                <Text style={styles.trackTitle}>{item.title}</Text>
                <Text style={styles.trackArtist}>{item.artist}</Text>
              </View>

              <TouchableOpacity 
                style={styles.addBtn}
                onPress={() => {
                  stopAudio();
                  onSelect(item);
                }}
              >
                <Text style={styles.addBtnText}>Add</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      )}
    </ModalWrapper>
  );
}

const styles = StyleSheet.create({
  overlay: {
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
  coverContainer: {
    width: 48,
    height: 48,
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
    marginRight: 12,
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  playBtn: {
    marginRight: 15,
  },
  trackInfo: {
    flex: 1,
  },
  trackTitle: {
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
