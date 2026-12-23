import React, { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, Dimensions, Image, Alert, Modal, ScrollView, TextInput, TouchableWithoutFeedback, Keyboard } from 'react-native';
import { CameraView, Camera } from 'expo-camera';
import { GestureHandlerRootView, GestureDetector, Gesture } from 'react-native-gesture-handler';
import Animated, { runOnJS } from 'react-native-reanimated';
import * as ImagePicker from 'expo-image-picker';
import { MaterialIcons, Ionicons, Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { axiosClient } from '../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../src/core/api/endpoints';
import { useToast } from '../../src/context/ToastContext';

// Native interactive overlays
import InteractableElement from '../../src/components/stories/InteractableElement';
import NativeDrawingCanvas from '../../src/components/stories/NativeDrawingCanvas';
import { uploadMedia } from '../../src/core/api/uploadMedia';

// Modals
import MusicSelectorModal from '../../src/components/stories/MusicSelectorModal';
import LocationPickerModal from '../../src/components/stories/LocationPickerModal';
import GIFPickerModal from '../../src/components/stories/GIFPickerModal';
import MentionPickerModal from '../../src/components/stories/MentionPickerModal';
import StickerPickerModal from '../../src/components/stories/StickerPickerModal';

import LocationTag from '../../src/components/stories/LocationTag';

const { width, height } = Dimensions.get('window');

interface OverlayElement {
  id: string;
  type: 'text' | 'sticker' | 'location' | 'music' | 'gif' | 'mention';
  content: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  color?: string;
  fontSize?: number;
  url?: string;
  variant?: number;
}

const FILTERS = [
  { name: 'Normal', overlay: 'transparent' },
  { name: 'Clarendon', overlay: 'rgba(127, 187, 227, 0.2)' },
  { name: 'Gingham', overlay: 'rgba(230, 230, 250, 0.2)' },
  { name: 'Moon', overlay: 'rgba(160, 160, 160, 0.4)' },
  { name: 'Lark', overlay: 'rgba(242, 242, 242, 0.2)' },
];

const CANVAS_COLORS = ['#ff7e5f', '#feb47b', '#8e4dff', '#00c6ff', '#0072ff', '#11998e', '#38ef7d'];

export default function CreateStoryScreen() {
  const router = useRouter();
  const { showSuccess, showError } = useToast();
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  
  // Modes: canvas (default solid color), camera (live view), image (selected photo)
  const [bgMode, setBgMode] = useState<'canvas' | 'camera' | 'image'>('canvas');
  const [canvasColorIndex, setCanvasColorIndex] = useState(0);

  const [type, setType] = useState<'front' | 'back'>('front');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [isPosting, setIsPosting] = useState(false);
  const cameraRef = useRef<CameraView>(null);
  
  // Modals state
  const [showStickersModal, setShowStickersModal] = useState(false);
  const [showMusicModal, setShowMusicModal] = useState(false);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [showGifModal, setShowGifModal] = useState(false);
  const [showMentionModal, setShowMentionModal] = useState(false);
  
  // Overlays and Drawing
  const [overlays, setOverlays] = useState<OverlayElement[]>([]);
  const [activeElementId, setActiveElementId] = useState<string | null>(null);
  
  // Drawing Canvas
  const [isDrawingMode, setIsDrawingMode] = useState(false);
  const [currentColor, setCurrentColor] = useState('#ffffff');
  const [drawingPaths, setDrawingPaths] = useState<any[]>([]);

  // Filter
  const [activeFilterIndex, setActiveFilterIndex] = useState(0);
  // Privacy & text controls
  const [privacy, setPrivacy] = useState<'public' | 'friends' | 'private'>('public');
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [textFontSize, setTextFontSize] = useState<'small' | 'medium' | 'large'>('medium');
  const [showTextControls, setShowTextControls] = useState(false);
  const TEXT_COLORS = ['#ffffff', '#000000', '#ff3b30', '#34c759', '#007aff', '#ffcc00', '#af52de', '#ff9500'];

  useEffect(() => {
    (async () => {
      const { status } = await Camera.requestCameraPermissionsAsync();
      setHasPermission(status === 'granted');
    })();
  }, []);

  const takePicture = async () => {
    if (cameraRef.current) {
      try {
        const photo = await cameraRef.current.takePictureAsync();
        if (photo?.uri) {
          setPhotoUri(photo.uri);
          setBgMode('image');
        }
      } catch (e: any) {
        showError(e.message);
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
      setBgMode('image');
    }
  };

  const handleCanvasTap = (e: any) => {
    if (isDrawingMode) return;
    // deselect if something is active; otherwise add a new text element
    if (activeElementId) {
      Keyboard.dismiss();
      setActiveElementId(null);
      setShowTextControls(false);
      return;
    }
    // RNGH v2 gesture events use e.x / e.y, not e.nativeEvent
    const locationX = e?.x ?? (width / 2);
    const locationY = e?.y ?? (height / 2);
    const newId = `overlay_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const fontSizeMap = { small: 24, medium: 32, large: 42 };
    setOverlays(prev => [...prev, {
      id: newId,
      type: 'text',
      content: '',
      x: locationX - 50,
      y: locationY - 20,
      scale: 1,
      rotation: 0,
      color: currentColor,
      fontSize: fontSizeMap[textFontSize],
    }]);
    setActiveElementId(newId);
    setShowTextControls(true);
  };

  const handleCanvasLongPress = (e: any) => {
    if (isDrawingMode) return;
    Keyboard.dismiss();
    setActiveElementId(null);
    setShowTextControls(false);
  };

  const updateOverlayData = (id: string, data: Partial<OverlayElement>) => {
    setOverlays(prev => prev.map(o => (o.id === id ? { ...o, ...data } : o)));
  };

  const deleteOverlay = (id: string) => {
    setOverlays(prev => prev.filter(o => o.id !== id));
    if (activeElementId === id) setActiveElementId(null);
  };

  const addSticker = (url: string) => {
    setOverlays(prev => [...prev, {
      id: `sticker_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      type: 'sticker',
      content: url,
      x: width / 2 - 75,
      y: height / 2 - 75,
      scale: 1,
      rotation: 0
    }]);
    setShowStickersModal(false);
  };

  const addLocation = (locName: string) => {
    setOverlays(prev => [...prev, {
      id: `loc_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      type: 'location',
      content: locName,
      variant: 0,
      x: width / 2 - 80,
      y: height / 2,
      scale: 1,
      rotation: 0
    }]);
    setShowLocationModal(false);
  };

  const addMusic = (track: any) => {
    const songName = typeof track === 'string' ? track : (track.title || track.name || 'Song');
    const url = typeof track === 'object' ? (track.audioUrl || track.url) : undefined;
    setOverlays(prev => [...prev, {
      id: `music_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      type: 'music',
      content: songName,
      url,
      x: width / 2 - 80,
      y: height / 2 + 50,
      scale: 1,
      rotation: 0
    }]);
    setShowMusicModal(false);
  };

  const addGif = (gifUrl: string) => {
    setOverlays(prev => [...prev, {
      id: `gif_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      type: 'gif',
      content: gifUrl,
      x: width / 2 - 75,
      y: height / 2 - 75,
      scale: 1,
      rotation: 0
    }]);
    setShowGifModal(false);
  };

  const addMention = (user: any) => {
    const rawHandle = user?.handle || user?.username || '';
    const cleanHandle = String(rawHandle).trim().replace(/^@+/, '');
    const userId = user?._id || user?.id || user?.userId;

    setOverlays(prev => [...prev, {
      id: `mention_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      type: 'mention',
      content: `@${cleanHandle}`,
      handle: cleanHandle || undefined,
      userId: userId || undefined,
      user: {
        _id: userId,
        handle: cleanHandle,
        name: user?.name || user?.username || cleanHandle,
        avatar: user?.profilePicture || user?.avatar,
      },
      x: width / 2 - 60,
      y: height / 2 - 20,
      scale: 1,
      rotation: 0
    }]);
    setShowMentionModal(false);
  };

  const handlePathAdded = (path: any) => {
    setDrawingPaths(prev => [...prev, path]);
  };

  const postStory = async () => {
    setIsPosting(true);
    
    try {
      let uploadedMediaUrl = '';
      if (bgMode === 'image' && photoUri) {
        const uploadRes = await uploadMedia(photoUri);
        uploadedMediaUrl = uploadRes?.data?.url || uploadRes?.fileUrl || uploadRes?.url || uploadRes?.filePath || '';
      }

      const textOverlays = overlays.filter(o => o.type === 'text' && o.content?.trim());
      const mainTextObj = textOverlays[0] || overlays.find(o => o.type === 'text');
      const mainText = textOverlays.map(o => o.content.trim()).join('\n') || (mainTextObj?.content || '');

      const musicOverlay = overlays.find(o => o.type === 'music');
      const musicData = musicOverlay ? { title: musicOverlay.content, url: musicOverlay.url } : undefined;

      const payload = {
        overlays,
        drawingPaths,
        filter: bgMode === 'image' ? FILTERS[activeFilterIndex].name : 'None',
        canvasColor: bgMode === 'canvas' ? CANVAS_COLORS[canvasColorIndex] : null
      };

      const storyPayload = {
        mediaUrl: uploadedMediaUrl,
        caption: mainText,
        content: mainText,
        text: mainText,
        backgroundColor: bgMode === 'canvas' ? CANVAS_COLORS[canvasColorIndex] : '#000000',
        textColor: mainTextObj?.color || '#FFFFFF',
        privacy: privacy,
        type: bgMode === 'canvas' ? 'text' : (photoUri?.toLowerCase().match(/\.(mp4|mov|webm)$/) ? 'video' : 'image'),
        music: musicData,
        overlays: payload
      };

      await axiosClient.post(ENDPOINTS.STORIES?.CREATE || '/stories', storyPayload);
      
      showSuccess('Story posted!');
      router.back();
    } catch (e: any) {
      console.error(e);
      showError(e?.response?.data?.message || e.message || 'Failed to post story');
    } finally {
      setIsPosting(false);
    }
  };

  if (hasPermission === null) return <View style={styles.container} />;
  if (hasPermission === false) return <Text style={{ color: '#fff' }}>No access to camera</Text>;

  return (
    <View style={styles.container}>
      <SafeAreaView style={styles.container}>
        {bgMode === 'camera' ? (
          <View style={styles.cameraContainer}>
            <CameraView style={styles.camera} facing={type} ref={cameraRef}>
              <View style={styles.cameraOverlay}>
                <TouchableOpacity style={styles.closeBtn} onPress={() => setBgMode('canvas')}>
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
            
            {/* Background Image or Solid Canvas */}
            {bgMode === 'image' && photoUri ? (
              <>
                <Image source={{ uri: photoUri }} style={StyleSheet.absoluteFill} />
                <View style={[StyleSheet.absoluteFill, { backgroundColor: FILTERS[activeFilterIndex].overlay }]} pointerEvents="none" />
              </>
            ) : (
              <View style={[StyleSheet.absoluteFill, { backgroundColor: CANVAS_COLORS[canvasColorIndex] }]} />
            )}
            
            {/* Background tap: tap to dismiss, long-press to add text */}
            <GestureDetector gesture={
              Gesture.Exclusive(
                Gesture.LongPress().minDuration(250).onStart((e) => runOnJS(handleCanvasLongPress)(e)),
                Gesture.Tap().onEnd((e) => runOnJS(handleCanvasTap)(e))
              )
            }>
              <Animated.View style={StyleSheet.absoluteFill} />
            </GestureDetector>

            {/* Native Free-hand Drawing Layer */}
            <NativeDrawingCanvas
              currentColor={currentColor}
              isDrawingMode={isDrawingMode}
              onPathAdded={handlePathAdded}
              paths={drawingPaths}
            />

            {/* Render Overlays */}
            {overlays.map((overlay) => (
              <InteractableElement
                key={overlay.id}
                id={overlay.id}
                initialX={overlay.x}
                initialY={overlay.y}
                isDrawingMode={isDrawingMode}
                isEditingText={overlay.type === 'text' && activeElementId === overlay.id}
                onTap={(id) => {
                  setActiveElementId(id);
                  if (overlay.type === 'location') {
                    // Cycle through location tag style variants (0 -> 1 -> 2 -> 3 -> 4 -> 0)
                    updateOverlayData(id, { variant: ((overlay.variant || 0) + 1) % 5 });
                  } else if (overlay.type === 'text') {
                    setShowTextControls(true);
                  }
                }}
                onUpdate={updateOverlayData}
                onDelete={deleteOverlay}
              >
                {overlay.type === 'text' && (
                  activeElementId === overlay.id ? (
                    <TextInput
                      style={[styles.overlayText, { color: overlay.color, fontSize: overlay.fontSize }]}
                      value={overlay.content}
                      onChangeText={(text) => updateOverlayData(overlay.id, { content: text })}
                      autoFocus
                      multiline
                      placeholder="Type..."
                      placeholderTextColor="rgba(255,255,255,0.7)"
                      onBlur={() => setActiveElementId(null)}
                    />
                  ) : (
                    <Text style={[styles.overlayText, { color: overlay.color, fontSize: overlay.fontSize }]}>
                      {overlay.content || '✏️ Tap to type'}
                    </Text>
                  )
                )}
                {overlay.type === 'sticker' && (
                  <Image source={{ uri: overlay.content }} style={{ width: 150, height: 150 }} resizeMode="contain" />
                )}
                {overlay.type === 'location' && (
                  <LocationTag
                    locationName={overlay.content}
                    variant={overlay.variant || 0}
                  />
                )}
                {overlay.type === 'music' && (
                  <View style={styles.tagLabel}>
                    <MaterialIcons name="music-note" size={24} color="#0d59f2" />
                    <Text style={[styles.tagText, { color: '#0d59f2' }]}>{overlay.content}</Text>
                  </View>
                )}
                {overlay.type === 'mention' && (
                  <View style={[styles.tagLabel, { backgroundColor: '#0d59f2' }]}>
                    <Text style={[styles.tagText, { color: '#fff', marginLeft: 0 }]}>{overlay.content}</Text>
                  </View>
                )}
                {overlay.type === 'gif' && (
                  <Image source={{ uri: overlay.content }} style={{ width: 150, height: 150 }} />
                )}
              </InteractableElement>
            ))}

            {/* Text Controls Panel - visible when a text element is active */}
            {activeElementId && overlays.find(o => o.id === activeElementId)?.type === 'text' && !isDrawingMode && (
              <View style={styles.textControlsPanel}>
                <View style={styles.textColorRow}>
                  {TEXT_COLORS.map(c => (
                    <TouchableOpacity
                      key={c}
                      onPress={() => updateOverlayData(activeElementId!, { color: c })}
                      style={[styles.textColorDot, { backgroundColor: c }, overlays.find(o => o.id === activeElementId)?.color === c && styles.textColorDotActive]}
                    />
                  ))}
                </View>
                <View style={styles.textSizeRow}>
                  {(['small', 'medium', 'large'] as const).map(size => (
                    <TouchableOpacity
                      key={size}
                      onPress={() => {
                        setTextFontSize(size);
                        updateOverlayData(activeElementId!, { fontSize: size === 'small' ? 24 : size === 'medium' ? 32 : 42 });
                      }}
                      style={[styles.textSizeBtn, textFontSize === size && styles.textSizeBtnActive]}
                    >
                      <Text style={[styles.textSizeBtnText, textFontSize === size && { color: '#fff' }]}>
                        {size === 'small' ? 'S' : size === 'medium' ? 'M' : 'L'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            <View style={styles.trashZone} pointerEvents="none">
               <Feather name="trash-2" size={32} color="rgba(255,255,255,0.5)" />
            </View>
            
            <TouchableOpacity style={styles.closeBtn} onPress={() => { 
              if (bgMode === 'image') { setBgMode('canvas'); setPhotoUri(null); }
              else { router.back(); }
            }}>
              <Ionicons name="arrow-back" size={32} color="#fff" />
            </TouchableOpacity>

            <View style={styles.rightToolbar}>
              {bgMode === 'canvas' && (
                <TouchableOpacity style={styles.toolbarBtn} onPress={() => setBgMode('camera')}>
                  <MaterialIcons name="camera-alt" size={28} color="#fff" />
                </TouchableOpacity>
              )}
              {bgMode === 'canvas' && (
                <TouchableOpacity style={styles.toolbarBtn} onPress={() => setCanvasColorIndex((prev) => (prev + 1) % CANVAS_COLORS.length)}>
                  <MaterialIcons name="color-lens" size={28} color="#fff" />
                </TouchableOpacity>
              )}

              <TouchableOpacity style={[styles.toolbarBtn, isDrawingMode && styles.toolbarBtnActive]} onPress={() => setIsDrawingMode(!isDrawingMode)}>
                <Feather name="pen-tool" size={28} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.toolbarBtn} onPress={() => setShowStickersModal(true)}>
                <MaterialIcons name="emoji-emotions" size={28} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.toolbarBtn} onPress={() => setShowGifModal(true)}>
                <MaterialIcons name="gif" size={28} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.toolbarBtn} onPress={() => setShowMusicModal(true)}>
                <MaterialIcons name="music-note" size={28} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.toolbarBtn} onPress={() => setShowLocationModal(true)}>
                <MaterialIcons name="location-on" size={28} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.toolbarBtn} onPress={() => setShowMentionModal(true)}>
                <MaterialIcons name="alternate-email" size={28} color="#fff" />
              </TouchableOpacity>
            </View>

            {/* Filters bar */}
            {!isDrawingMode && bgMode === 'image' && (
              <ScrollView horizontal style={styles.filtersScroll} showsHorizontalScrollIndicator={false}>
                {FILTERS.map((f, i) => (
                  <TouchableOpacity key={f.name} onPress={() => setActiveFilterIndex(i)} style={styles.filterBtn}>
                    <View style={[styles.filterPreview, { backgroundColor: f.overlay }, activeFilterIndex === i && styles.filterActive]} />
                    <Text style={styles.filterText}>{f.name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}

            <TouchableOpacity 
              style={[styles.postBtn, isPosting && { opacity: 0.7 }]} 
              onPress={() => setShowPrivacyModal(true)}
              disabled={isPosting}
            >
              <Text style={styles.postBtnText}>{isPosting ? 'Posting...' : 'Share Story'}</Text>
              <Ionicons name="send" size={20} color="#fff" />
            </TouchableOpacity>
          </View>
        )}
      </SafeAreaView>

      <StickerPickerModal visible={showStickersModal} onClose={() => setShowStickersModal(false)} onSelect={addSticker} />

      <LocationPickerModal visible={showLocationModal} onClose={() => setShowLocationModal(false)} onSelect={addLocation} />
      <MusicSelectorModal visible={showMusicModal} onClose={() => setShowMusicModal(false)} onSelect={addMusic} />
      <GIFPickerModal visible={showGifModal} onClose={() => setShowGifModal(false)} onSelect={addGif} />
      <MentionPickerModal visible={showMentionModal} onClose={() => setShowMentionModal(false)} onSelect={addMention} />

      {/* Privacy Selector Modal */}
      <Modal visible={showPrivacyModal} animationType="slide" transparent>
        <TouchableOpacity style={styles.modalBg} activeOpacity={1} onPress={() => setShowPrivacyModal(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Who can see this story?</Text>
              <TouchableOpacity onPress={() => setShowPrivacyModal(false)}>
                <Ionicons name="close" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
            {([
              ['public', 'Public', 'Everyone can view', 'earth'],
              ['friends', 'Friends', 'Only your friends', 'people'],
              ['private', 'Private', 'Only you', 'lock-closed'],
            ] as const).map(([val, label, desc, icon]) => (
              <TouchableOpacity
                key={val}
                onPress={() => setPrivacy(val)}
                style={{ flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 12, marginBottom: 8, backgroundColor: privacy === val ? 'rgba(13,89,242,0.2)' : '#0f172a' }}
              >
                <Ionicons name={icon as any} size={24} color={privacy === val ? '#0d59f2' : '#64748b'} style={{ marginRight: 12 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 16 }}>{label}</Text>
                  <Text style={{ color: '#64748b', fontSize: 13 }}>{desc}</Text>
                </View>
                {privacy === val && <MaterialIcons name="check-circle" size={22} color="#0d59f2" />}
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={[styles.postBtn, { position: 'relative', bottom: 0, right: 0, width: '100%', justifyContent: 'center', marginTop: 8 }]}
              onPress={() => { setShowPrivacyModal(false); postStory(); }}
              disabled={isPosting}
            >
              <Text style={styles.postBtnText}>{isPosting ? 'Posting...' : 'Share Story'}</Text>
              <Ionicons name="send" size={20} color="#fff" />
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  cameraContainer: { flex: 1, borderRadius: 20, overflow: 'hidden' },
  camera: { flex: 1 },
  cameraOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.1)', justifyContent: 'space-between' },
  closeBtn: { position: 'absolute', top: 50, left: 20, zIndex: 10, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 10 },
  flipBtn: { position: 'absolute', top: 50, right: 20, zIndex: 10, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 10 },
  bottomControls: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', paddingBottom: 50, paddingHorizontal: 20, position: 'absolute', bottom: 0, left: 0, right: 0 },
  galleryBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.2)', justifyContent: 'center', alignItems: 'center' },
  captureBtnOuter: { width: 80, height: 80, borderRadius: 40, borderWidth: 4, borderColor: '#fff', justifyContent: 'center', alignItems: 'center' },
  captureBtnInner: { width: 66, height: 66, borderRadius: 33, backgroundColor: '#fff' },
  previewContainer: { flex: 1, backgroundColor: '#000' },
  rightToolbar: { position: 'absolute', top: 100, right: 20, alignItems: 'center', zIndex: 10 },
  toolbarBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', marginBottom: 15 },
  toolbarBtnActive: { backgroundColor: '#0d59f2' },
  postBtn: { position: 'absolute', bottom: 40, right: 20, backgroundColor: '#0d59f2', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 30, zIndex: 10 },
  postBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 16, marginRight: 8 },
  overlayText: { fontWeight: 'bold', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.75)', textShadowOffset: { width: -1, height: 1 }, textShadowRadius: 10, minWidth: 100 },
  tagLabel: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20 },
  tagText: { fontWeight: 'bold', fontSize: 18, marginLeft: 8 },
  trashZone: { position: 'absolute', bottom: 120, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#1e293b', borderTopLeftRadius: 20, borderTopRightRadius: 20, minHeight: 300 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#334155' },
  modalTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  filtersScroll: { position: 'absolute', bottom: 100, left: 20, right: 20, zIndex: 10 },
  filterBtn: { alignItems: 'center', marginRight: 15 },
  filterPreview: { width: 60, height: 60, borderRadius: 30, borderWidth: 2, borderColor: 'transparent', backgroundColor: '#fff' },
  filterActive: { borderColor: '#0d59f2' },
  filterText: { color: '#fff', marginTop: 5, fontSize: 12, fontWeight: 'bold' },
  textControlsPanel: { position: 'absolute', bottom: 160, left: 20, right: 20, backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: 16, padding: 14, zIndex: 20 },
  textColorRow: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginBottom: 12 },
  textColorDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: 'transparent' },
  textColorDotActive: { borderColor: '#fff', transform: [{ scale: 1.25 }] },
  textSizeRow: { flexDirection: 'row', justifyContent: 'center', gap: 12 },
  textSizeBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.2)', justifyContent: 'center', alignItems: 'center' },
  textSizeBtnActive: { backgroundColor: '#0d59f2' },
  textSizeBtnText: { color: 'rgba(255,255,255,0.7)', fontWeight: 'bold', fontSize: 18 },
});
