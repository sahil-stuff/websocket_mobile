import React, { useState, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  Platform,
  StatusBar,
  ScrollView,
  ActivityIndicator,
  Share,
  Linking,
  Alert,
} from 'react-native';
import * as FileSystem from 'expo-file-system';
import { Image } from 'expo-image';
import { Video, ResizeMode } from 'expo-av';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

export interface LightboxMediaItem {
  url: string;
  type?: 'image' | 'video';
  authorName?: string;
  caption?: string;
}

interface MediaLightboxModalProps {
  visible: boolean;
  media: LightboxMediaItem | LightboxMediaItem[] | null;
  initialIndex?: number;
  onClose: () => void;
}

export const MediaLightboxModal: React.FC<MediaLightboxModalProps> = ({
  visible,
  media,
  initialIndex = 0,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [imageLoading, setImageLoading] = useState(false);
  const scrollViewRef = useRef<ScrollView>(null);

  if (!visible || !media) return null;

  const items: LightboxMediaItem[] = Array.isArray(media) ? media : [media];
  const currentItem = items[currentIndex] || items[0];

  if (!currentItem || !currentItem.url) return null;

  const isVideo =
    currentItem.type === 'video' ||
    Boolean(currentItem.url.match(/\.(mp4|mov|webm|avi|mkv)(\?.*)?$/i));

  const handleShare = async () => {
    try {
      await Share.share({
        message: currentItem.url,
        url: currentItem.url,
      });
    } catch (e) {
      console.warn('Share error:', e);
    }
  };

  const handleOpenExternal = async () => {
    try {
      await Linking.openURL(currentItem.url);
    } catch {
      Alert.alert('Unable to open', 'Could not open this media URL externally.');
    }
  };

  const handleDownload = async () => {
    try {
      if (Platform.OS === 'web') {
        await Linking.openURL(currentItem.url);
        return;
      }
      const ext = isVideo ? 'mp4' : 'jpg';
      const dest = `${FileSystem.documentDirectory}astra_media_${Date.now()}.${ext}`;
      const result = await FileSystem.downloadAsync(currentItem.url, dest);
      if (result.status === 200) {
        await Share.share({ url: result.uri, message: 'Downloaded media' });
      } else {
        Alert.alert('Download failed', `Server returned status ${result.status}`);
      }
    } catch (e: any) {
      Alert.alert('Download failed', e?.message || 'Could not download file.');
    }
  };

  const handleNext = () => {
    if (currentIndex < items.length - 1) {
      setCurrentIndex(currentIndex + 1);
    }
  };

  const handlePrev = () => {
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <StatusBar barStyle="light-content" backgroundColor="#000000" />

        {/* Top Floating Header */}
        <View style={[styles.header, { paddingTop: Math.max(insets.top, 24) }]}>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={onClose}
            hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
            activeOpacity={0.7}
          >
            <MaterialIcons name="close" size={24} color="#ffffff" />
          </TouchableOpacity>

          <View style={styles.headerInfo}>
            {currentItem.authorName ? (
              <Text style={styles.authorText} numberOfLines={1}>
                {currentItem.authorName}
              </Text>
            ) : null}
            {items.length > 1 ? (
              <Text style={styles.counterText}>
                {currentIndex + 1} / {items.length}
              </Text>
            ) : null}
          </View>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity
              style={styles.headerBtn}
              onPress={handleOpenExternal}
              hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
              activeOpacity={0.7}
            >
              <Feather name="external-link" size={18} color="#ffffff" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.headerBtn}
              onPress={handleDownload}
              hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
              activeOpacity={0.7}
            >
              <Feather name="download" size={18} color="#ffffff" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.headerBtn}
              onPress={handleShare}
              hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
              activeOpacity={0.7}
            >
              <Feather name="share-2" size={18} color="#ffffff" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Media Presentation Container */}
        <View style={styles.mediaContainer}>
          {isVideo ? (
            <View style={styles.videoWrapper}>
              <Video
                source={{ uri: currentItem.url }}
                style={styles.video}
                useNativeControls
                resizeMode={ResizeMode.CONTAIN}
                shouldPlay
                isLooping
              />
            </View>
          ) : (
            <ScrollView
              ref={scrollViewRef}
              style={styles.zoomScroll}
              contentContainerStyle={styles.zoomContent}
              maximumZoomScale={4}
              minimumZoomScale={1}
              centerContent
              showsHorizontalScrollIndicator={false}
              showsVerticalScrollIndicator={false}
            >
              <Image
                source={{ uri: currentItem.url }}
                style={styles.image}
                contentFit="contain"
                onLoadStart={() => setImageLoading(true)}
                onLoadEnd={() => setImageLoading(false)}
              />
              {imageLoading && (
                <View style={styles.loaderOverlay}>
                  <ActivityIndicator size="large" color="#3b82f6" />
                </View>
              )}
            </ScrollView>
          )}

          {/* Multi-item Navigation Arrows */}
          {items.length > 1 && currentIndex > 0 && (
            <TouchableOpacity style={[styles.navBtn, styles.navBtnLeft]} onPress={handlePrev}>
              <MaterialIcons name="chevron-left" size={32} color="#ffffff" />
            </TouchableOpacity>
          )}

          {items.length > 1 && currentIndex < items.length - 1 && (
            <TouchableOpacity style={[styles.navBtn, styles.navBtnRight]} onPress={handleNext}>
              <MaterialIcons name="chevron-right" size={32} color="#ffffff" />
            </TouchableOpacity>
          )}
        </View>

        {/* Caption Overlay */}
        {currentItem.caption ? (
          <View style={[styles.captionBox, { paddingBottom: Math.max(insets.bottom, 20) }]}>
            <Text style={styles.captionText}>{currentItem.caption}</Text>
          </View>
        ) : null}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: '#030712fa',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    zIndex: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerInfo: {
    alignItems: 'center',
    flex: 1,
    marginHorizontal: 12,
  },
  authorText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  counterText: {
    color: '#94a3b8',
    fontSize: 12,
    marginTop: 2,
  },
  mediaContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  zoomScroll: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
  },
  zoomContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  image: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT * 0.8,
  },
  videoWrapper: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT * 0.75,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000',
  },
  video: {
    width: '100%',
    height: '100%',
  },
  loaderOverlay: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
  navBtn: {
    position: 'absolute',
    top: '50%',
    marginTop: -24,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  navBtnLeft: {
    left: 12,
  },
  navBtnRight: {
    right: 12,
  },
  captionBox: {
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  captionText: {
    color: '#e2e8f0',
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
});

