import React, { useRef, useEffect, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ActivityIndicator, ViewStyle } from 'react-native';
import { Video, ResizeMode, AVPlaybackStatus } from 'expo-av';
import { MaterialIcons, Feather } from '@expo/vector-icons';

interface FeedVideoPlayerProps {
  uri: string;
  isActive: boolean;
  style?: ViewStyle;
  onPress?: () => void;
  aspectRatio?: number;
}

export const FeedVideoPlayer: React.FC<FeedVideoPlayerProps> = ({
  uri,
  isActive,
  style,
  onPress,
  aspectRatio,
}) => {
  const clampedRatio = Math.min(1.91, Math.max(0.8, aspectRatio || 16 / 9));
  const videoRef = useRef<Video>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);

  useEffect(() => {
    if (!videoRef.current || !isLoaded) return;

    if (isActive) {
      videoRef.current.playAsync().catch(() => {});
    } else {
      videoRef.current.pauseAsync().catch(() => {});
    }
  }, [isActive, isLoaded]);

  const handlePlaybackStatusUpdate = (status: AVPlaybackStatus) => {
    if (status.isLoaded) {
      setIsLoaded(true);
      setIsPlaying(status.isPlaying);
    }
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    videoRef.current.setIsMutedAsync(nextMuted).catch(() => {});
  };

  return (
    <View style={[styles.container, { aspectRatio: clampedRatio }, style]}>
      <Video
        ref={videoRef}
        source={{ uri }}
        style={styles.video}
        resizeMode={ResizeMode.COVER}
        isLooping
        isMuted={isMuted}
        onPlaybackStatusUpdate={handlePlaybackStatusUpdate}
      />

      {!isLoaded && (
        <View style={styles.loaderBox}>
          <ActivityIndicator color="#3b82f6" size="small" />
        </View>
      )}

      {/* Tap Overlay to open in Lightbox */}
      <TouchableOpacity
        style={styles.touchOverlay}
        onPress={onPress}
        activeOpacity={0.9}
      />

      {/* Bottom Control Bar */}
      <View style={styles.controlBar} pointerEvents="box-none">
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={toggleMute}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <MaterialIcons
            name={isMuted ? 'volume-off' : 'volume-up'}
            size={18}
            color="#ffffff"
          />
        </TouchableOpacity>

        {onPress && (
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={onPress}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Feather name="maximize-2" size={16} color="#ffffff" />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxHeight: 420,
    backgroundColor: '#000000',
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
  },
  video: {
    width: '100%',
    height: '100%',
  },
  touchOverlay: {
    ...StyleSheet.absoluteFillObject,
  },
  loaderBox: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  controlBar: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    flexDirection: 'row',
    gap: 8,
    zIndex: 10,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
});

