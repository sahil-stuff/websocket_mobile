import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity, Dimensions, Animated, TextInput } from 'react-native';
import { Video, ResizeMode } from 'expo-av';
import Svg, { Path } from 'react-native-svg';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useSelector } from 'react-redux';
import { MaterialIcons } from '@expo/vector-icons';
import { axiosClient } from '../../src/core/api/axiosClient';
import { ENDPOINTS, SOCKET_SERVER_URL } from '../../src/core/api/endpoints';
import { useAlert } from '../../src/context/AlertContext';
import { useToast } from '../../src/context/ToastContext';
import LocationTag from '../../src/components/stories/LocationTag';
import StoryViewersModal from '../../src/components/stories/StoryViewersModal';
import { useUserProfileNavigation } from '../../src/hooks/useUserProfileNavigation';

const { width, height } = Dimensions.get('window');
const STORY_DURATION = 5000;

import { getMediaUrl } from '../../src/utils/mediaUtils';

const isVideoStory = (story: any): boolean => {
  if (!story) return false;
  if (story.mediaType === 'video' || story.type === 'video') return true;
  const mediaUrl = String(story.mediaUrl || story.media || story.url || '');
  return /\.(mp4|mov|webm|m4v|3gp)(\?.*)?$/i.test(mediaUrl);
};

/**
 * Normalizes a story mention overlay item into a valid UserIdentityTarget.
 * Prioritizes nested user, handle, userId, or handle extracted from item.content.
 * Explicitly rejects canvas/overlay document IDs (e.g. starting with "mention_")
 * so they are never mistakenly used as user IDs.
 */
export const normalizeStoryMentionUser = (item: any) => {
  if (!item) return null;

  // 1. If explicit nested user object exists, use it
  if (item.user && typeof item.user === 'object') {
    return item.user;
  }

  // 2. Extract handle from item.handle or parse from item.content ("@username" -> "username")
  let handle: string | undefined;
  if (typeof item.handle === 'string' && item.handle.trim().length > 0) {
    handle = item.handle.trim().replace(/^@+/, '');
  } else if (typeof item.content === 'string') {
    const trimmed = item.content.trim().replace(/^@+/, '');
    if (trimmed.length > 0) {
      handle = trimmed;
    }
  }

  // 3. Extract userId, but NEVER use canvas/overlay item IDs (e.g. mention_1730...)
  let userId: string | undefined;
  const rawUserId = item.userId || item._id;
  if (rawUserId && typeof rawUserId === 'string' && !rawUserId.startsWith('mention_')) {
    userId = rawUserId;
  }

  if (!handle && !userId) {
    return null;
  }

  return {
    handle,
    _id: userId,
    userId,
    name: handle || item.name || 'User',
  };
};

export default function StoryViewerScreen() {
  const router = useRouter();
  const { navigateToProfile } = useUserProfileNavigation();
  const { initialUserId } = useLocalSearchParams();
  const authUser = useSelector((state: any) => state.auth.user);
  const { showConfirm } = useAlert();
  const { showSuccess, showError } = useToast();

  const [storyGroups, setStoryGroups] = useState<any[]>([]);
  const [currentGroupIndex, setCurrentGroupIndex] = useState(0);
  const [currentStoryIndex, setCurrentStoryIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [likedStories, setLikedStories] = useState<Set<string>>(new Set());
  const [likeCounts, setLikeCounts] = useState<Record<string, number>>({});
  const [replyText, setReplyText] = useState('');
  const [showViewersModal, setShowViewersModal] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const progressAnim = useRef(new Animated.Value(0)).current;
  const isPausedRef = useRef(false);
  const isNavigatedToProfileRef = useRef(false);
  const videoRef = useRef<Video>(null);

  useEffect(() => {
    loadStories();
  }, []);

  const loadStories = async () => {
    try {
      const response = await axiosClient.get(ENDPOINTS.STORIES.GET_ALL);
      const resData = response.data?.data?.stories || response.data?.stories || response.data?.data || response.data || [];
      let rawStories: any[] = [];
      if (Array.isArray(resData)) {
        rawStories = resData;
      } else if (typeof resData === 'object') {
        const storiesList = resData.stories || resData.items || [];
        const userSt = resData.userStories || resData.myStories || [];
        const friendSt = resData.friendStories || resData.friendsStories || [];
        rawStories = Array.isArray(storiesList) && storiesList.length > 0 ? storiesList : [...userSt, ...friendSt];
      }

      const groups: any[] = [];
      rawStories.forEach((st: any) => {
        const userObj = st.user || st.author || st.creator || (typeof st.userId === 'object' ? st.userId : { _id: st.userId || authUser?._id, name: authUser?.name || 'User', avatar: authUser?.avatar });
        if (!userObj || !userObj._id) return;
        
        let group = groups.find(g => g.user._id === userObj._id);
        if (!group) {
          group = { user: userObj, stories: [] };
          groups.push(group);
        }
        let parsedOverlays: any = null;
        if (st.overlays) {
          try {
            parsedOverlays = typeof st.overlays === 'string' ? JSON.parse(st.overlays) : st.overlays;
          } catch (_) {}
        }
        const overlayElements = parsedOverlays?.overlays || [];
        const textOverlayObj = overlayElements.find((o: any) => o.type === 'text');
        const extractedCaption = st.caption || st.content || textOverlayObj?.content || (typeof st.text === 'string' ? st.text : '');
        const extractedBgColor = st.backgroundColor && st.backgroundColor !== '#000000' ? st.backgroundColor : (parsedOverlays?.canvasColor || '#ff7e5f');

        group.stories.push({
          ...st,
          caption: extractedCaption,
          backgroundColor: extractedBgColor,
          mediaUrl: st.mediaUrl || st.media || st.url || st.image
        });
      });

      setStoryGroups(groups);

      if (initialUserId && groups.length > 0) {
        const idx = groups.findIndex(g => g.user._id === initialUserId);
        if (idx !== -1) setCurrentGroupIndex(idx);
      }
    } catch (err) {
      console.error('Failed to load stories:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (storyGroups.length > 0 && !loading) {
      setIsPaused(false);
      isPausedRef.current = false;
      const activeStory = storyGroups[currentGroupIndex]?.stories[currentStoryIndex];
      if (isVideoStory(activeStory)) {
        progressAnim.setValue(0);
      } else {
        startAnimation();
      }
    }
    return () => {
      progressAnim.stopAnimation();
    };
  }, [currentGroupIndex, currentStoryIndex, storyGroups, loading]);

  const startAnimation = () => {
    progressAnim.setValue(0);
    Animated.timing(progressAnim, {
      toValue: 1,
      duration: STORY_DURATION,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished && !isPausedRef.current) {
        handleNext();
      }
    });
  };

  const handleNext = () => {
    progressAnim.stopAnimation();
    const group = storyGroups[currentGroupIndex];
    if (currentStoryIndex < group.stories.length - 1) {
      setCurrentStoryIndex(currentStoryIndex + 1);
    } else if (currentGroupIndex < storyGroups.length - 1) {
      setCurrentGroupIndex(currentGroupIndex + 1);
      setCurrentStoryIndex(0);
    } else {
      router.back();
    }
  };

  const handlePrev = () => {
    progressAnim.stopAnimation();
    if (currentStoryIndex > 0) {
      setCurrentStoryIndex(currentStoryIndex - 1);
    } else if (currentGroupIndex > 0) {
      const prevGroup = storyGroups[currentGroupIndex - 1];
      setCurrentGroupIndex(currentGroupIndex - 1);
      setCurrentStoryIndex(prevGroup.stories.length - 1);
    }
  };

  const markViewed = async (storyId: string) => {
    try { await axiosClient.post(ENDPOINTS.STORIES.VIEW(storyId)); } catch (_) {}
  };

  useEffect(() => {
    if (!storyGroups.length || loading) return;
    const story = storyGroups[currentGroupIndex]?.stories[currentStoryIndex];
    if (story?._id) {
      markViewed(story._id);
      setLikeCounts(prev => ({ ...prev, [story._id]: story.likesCount ?? story.likes?.length ?? 0 }));
    }
  }, [currentGroupIndex, currentStoryIndex, storyGroups, loading]);

  const handleLike = async () => {
    const story = storyGroups[currentGroupIndex]?.stories[currentStoryIndex];
    if (!story?._id) return;
    const sid = story._id;
    const wasLiked = likedStories.has(sid);
    setLikedStories(prev => { const n = new Set(prev); wasLiked ? n.delete(sid) : n.add(sid); return n; });
    setLikeCounts(prev => ({ ...prev, [sid]: Math.max(0, (prev[sid] || 0) + (wasLiked ? -1 : 1)) }));
    try { await axiosClient.post(ENDPOINTS.STORIES.LIKE(sid)); } catch (_) {}
  };

  const handleSendReply = async () => {
    if (!replyText.trim()) return;
    const story = storyGroups[currentGroupIndex]?.stories[currentStoryIndex];
    if (!story?._id) return;
    const text = replyText.trim();
    setReplyText('');
    try {
      await axiosClient.post(ENDPOINTS.STORIES.REPLY(story._id), { text, message: text });
      showSuccess('Reply sent');
    } catch (err: any) {
      setReplyText(text);
      showError(err?.response?.data?.message || 'Failed to send reply');
    }
  };

  const timeAgo = (dateStr?: string) => {
    if (!dateStr) return '';
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  };

  const handlePressIn = () => {
    isPausedRef.current = true;
    setIsPaused(true);
    progressAnim.stopAnimation();
  };

  const handlePressOut = () => {
    isPausedRef.current = false;
    setIsPaused(false);
    const activeStory = storyGroups[currentGroupIndex]?.stories[currentStoryIndex];
    if (isVideoStory(activeStory)) {
      return;
    }
    const currentValue = (progressAnim as any)._value || 0;
    const remainingTime = Math.max(100, STORY_DURATION * (1 - currentValue));
    Animated.timing(progressAnim, {
      toValue: 1,
      duration: remainingTime,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished && !isPausedRef.current) {
        handleNext();
      }
    });
  };

  useFocusEffect(
    useCallback(() => {
      if (isNavigatedToProfileRef.current) {
        isNavigatedToProfileRef.current = false;
        isPausedRef.current = false;
        handlePressOut();
      }
    }, [currentGroupIndex, currentStoryIndex, storyGroups, loading])
  );

  const handleAuthorPress = () => {
    const authorUser = storyGroups[currentGroupIndex]?.user;
    if (!authorUser) return;
    isPausedRef.current = true;
    progressAnim.stopAnimation();
    isNavigatedToProfileRef.current = true;
    navigateToProfile(authorUser, { rootStack: true });
  };

  const handleMentionPress = (item: any) => {
    const targetUser = normalizeStoryMentionUser(item);
    if (!targetUser) return;

    isPausedRef.current = true;
    progressAnim.stopAnimation();
    isNavigatedToProfileRef.current = true;

    const didNavigate = navigateToProfile(targetUser, { rootStack: true });
    if (!didNavigate) {
      isNavigatedToProfileRef.current = false;
      isPausedRef.current = false;
      handlePressOut();
    }
  };

  const handleDeleteStory = async () => {
    const group = storyGroups[currentGroupIndex];
    const story = group?.stories[currentStoryIndex];
    if (!story?._id) return;
    
    isPausedRef.current = true;
    progressAnim.stopAnimation();

    showConfirm({
      title: 'Delete Story',
      message: 'Are you sure you want to delete this story permanently?',
      confirmText: 'Delete',
      cancelText: 'Cancel',
      isDestructive: true,
      onConfirm: async () => {
        try {
          await axiosClient.delete(ENDPOINTS.STORIES.DELETE(story._id));
          showSuccess('Story deleted successfully');
          
          // Remove story from local React state
          const updatedGroupStories = group.stories.filter((s: any) => s._id !== story._id);
          if (updatedGroupStories.length > 0) {
            const updatedGroups = [...storyGroups];
            updatedGroups[currentGroupIndex] = { ...group, stories: updatedGroupStories };
            setStoryGroups(updatedGroups);
            setCurrentStoryIndex(Math.max(0, currentStoryIndex - 1));
          } else {
            const updatedGroups = storyGroups.filter((_, idx) => idx !== currentGroupIndex);
            if (updatedGroups.length > 0) {
              setStoryGroups(updatedGroups);
              setCurrentGroupIndex(Math.max(0, currentGroupIndex - 1));
              setCurrentStoryIndex(0);
            } else {
              router.back();
            }
          }
        } catch (err) {
          showError('Could not delete story');
        }
      }
    });
  };

  if (loading || storyGroups.length === 0) {
    return <View style={s.container}><MaterialIcons name="hourglass-empty" size={40} color="#fff" /></View>;
  }

  const currentGroup = storyGroups[currentGroupIndex];
  const currentStory = currentGroup.stories[currentStoryIndex];
  const isOwn = currentGroup.user._id === authUser?._id;

  const initials = (name: string) => name ? name.substring(0, 2).toUpperCase() : 'U';

  // Parse overlays object if stringified
  let parsedOverlaysObj: any = null;
  if (currentStory.overlays) {
    try {
      parsedOverlaysObj = typeof currentStory.overlays === 'string' ? JSON.parse(currentStory.overlays) : currentStory.overlays;
    } catch (_) {}
  }
  const overlayList = parsedOverlaysObj?.overlays || [];
  const drawingPaths = parsedOverlaysObj?.drawingPaths || currentStory.drawingPaths || currentStory.drawings || [];

  const musicOverlay = overlayList.find((o: any) => o.type === 'music');
  const musicTitle = musicOverlay?.content || musicOverlay?.title || currentStory.music?.title || currentStory.music?.name;
  const musicArtist = musicOverlay?.artist || currentStory.music?.artist;
  const hasMusic = Boolean(musicTitle);

  const locationOverlay = overlayList.find((o: any) => o.type === 'location');
  const locationName = locationOverlay?.content || currentStory.address || currentStory.locationName;
  const hasLocation = Boolean(locationName);

  const storyTextContent = currentStory.caption || currentStory.content || (typeof currentStory.text === 'string' ? currentStory.text : '') || '✨ Story';
  const isTextStory = !currentStory.mediaUrl || currentStory.type === 'text' || currentStory.mediaType === 'text';
  const isVideo = !isTextStory && isVideoStory(currentStory);
  const hasTextOverlay = overlayList.some((o: any) => o.type === 'text' && o.content);

  return (
    <View style={s.container}>
      {/* Media Layer */}
      <View style={s.mediaContainer}>
        {isTextStory ? (
          <View style={[s.textStoryBg, { backgroundColor: currentStory.backgroundColor || '#ff7e5f' }]}>
            {!hasTextOverlay && (
              <Text style={[s.textStoryText, { color: currentStory.textColor || '#ffffff' }]}>
                {storyTextContent}
              </Text>
            )}
          </View>
        ) : isVideo ? (
          <>
            <Video
              key={currentStory._id || `${currentGroupIndex}-${currentStoryIndex}`}
              ref={videoRef}
              source={{ uri: getMediaUrl(currentStory.mediaUrl) }}
              style={s.mediaImage}
              resizeMode={ResizeMode.CONTAIN}
              shouldPlay={!isPaused && !showViewersModal}
              isLooping={false}
              onPlaybackStatusUpdate={(status) => {
                if (!status.isLoaded) return;
                if (status.durationMillis && status.durationMillis > 0) {
                  progressAnim.setValue(Math.min(1, status.positionMillis / status.durationMillis));
                }
                if (status.didJustFinish && !isPausedRef.current) {
                  handleNext();
                }
              }}
            />
            {currentStory.caption && (
              <View style={s.captionOverlay}>
                <Text style={s.captionText}>{currentStory.caption}</Text>
              </View>
            )}
          </>
        ) : (
          <>
            <Image source={{ uri: getMediaUrl(currentStory.mediaUrl) }} style={s.mediaImage} resizeMode="contain" />
            {currentStory.caption && (
              <View style={s.captionOverlay}>
                <Text style={s.captionText}>{currentStory.caption}</Text>
              </View>
            )}
          </>
        )}

        {/* SVG Drawing Layer */}
        {Array.isArray(drawingPaths) && drawingPaths.length > 0 && (
          <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
            {drawingPaths.map((p: any, idx: number) => (
              <Path 
                key={idx} 
                d={p.d || p.path || p} 
                stroke={p.color || '#ffffff'} 
                strokeWidth={p.strokeWidth || 5} 
                fill="none" 
                strokeLinecap="round" 
                strokeLinejoin="round" 
              />
            ))}
          </Svg>
        )}

        {/* Rich Overlays: Music Pill Badge */}
        {hasMusic && (
          <View style={{ position: 'absolute', bottom: 100, alignSelf: 'center', backgroundColor: '#ffffff', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 24, flexDirection: 'row', alignItems: 'center', gap: 8, elevation: 6, shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.3, shadowRadius: 5 }}>
            <MaterialIcons name="music-note" size={18} color="#007aff" />
            <Text style={{ color: '#007aff', fontSize: 13, fontWeight: 'bold' }}>
              {musicTitle} {musicArtist ? `• ${musicArtist}` : ''}
            </Text>
          </View>
        )}

        {/* Rich Overlays: Location Badge */}
        {hasLocation && !overlayList.some((o: any) => o.type === 'location') && (
          <View style={{ position: 'absolute', top: 110, left: 16 }}>
            <LocationTag locationName={locationName} variant={locationOverlay?.variant || 0} />
          </View>
        )}

        {/* Rich Overlays: Stickers, Gifs, Mentions & Text from overlayList at exact Canvas X, Y coordinates */}
        {overlayList.map((item: any, idx: number) => {
          if (item.type === 'location') {
            return (
              <View key={item.id || idx} style={{ position: 'absolute', left: item.x ?? 40, top: item.y ?? 200, transform: [{ scale: item.scale || 1 }, { rotate: `${item.rotation || 0}deg` }] }}>
                <LocationTag locationName={item.content} variant={item.variant || 0} />
              </View>
            );
          }
          if (item.type === 'sticker' || item.type === 'gif') {
            const isEmoji = !item.content?.startsWith('http');
            return (
              <View key={item.id || idx} style={{ position: 'absolute', left: item.x ?? 100, top: item.y ?? 200, transform: [{ scale: item.scale || 1 }, { rotate: `${item.rotation || 0}deg` }] }}>
                {isEmoji ? (
                  <Text style={{ fontSize: 44 }}>{item.content}</Text>
                ) : (
                  <Image source={{ uri: item.content }} style={{ width: 150, height: 150 }} resizeMode="contain" />
                )}
              </View>
            );
          }
          if (item.type === 'mention') {
            // Rendered in interactiveOverlaysLayer above tapZones
            return null;
          }
          if (item.type === 'text') {
            return (
              <View key={item.id || idx} style={{ position: 'absolute', left: item.x ?? 40, top: item.y ?? 250, paddingHorizontal: 10, paddingVertical: 4 }}>
                <Text style={{ color: item.color || '#000000', fontSize: item.fontSize || 32, fontWeight: 'bold' }}>
                  {item.content}
                </Text>
              </View>
            );
          }
          return null;
        })}

        {/* Fallback stickers array from story object */}
        {Array.isArray(currentStory.stickers) && currentStory.stickers.map((st: any, idx: number) => (
          <View key={idx} style={{ position: 'absolute', left: st.position?.x ?? 50, top: st.position?.y ?? 200, backgroundColor: 'rgba(0,0,0,0.5)', padding: 6, borderRadius: 8 }}>
            <Text style={{ fontSize: 28 }}>{st.emoji || st.text || '⭐'}</Text>
          </View>
        ))}
      </View>

      {/* Tap Zones */}
      <View style={s.tapZones}>
        <TouchableOpacity 
          style={s.tapLeft} 
          onPress={handlePrev} 
          onPressIn={handlePressIn} 
          onPressOut={handlePressOut}
          activeOpacity={1}
        />
        <TouchableOpacity 
          style={s.tapRight} 
          onPress={handleNext} 
          onPressIn={handlePressIn} 
          onPressOut={handlePressOut}
          activeOpacity={1}
        />
      </View>

      {/* Interactive Overlays Layer (Mentions) - Elevated above tapZones */}
      <View style={[StyleSheet.absoluteFill, s.interactiveOverlaysLayer]} pointerEvents="box-none">
        {overlayList.map((item: any, idx: number) => {
          if (item.type !== 'mention') return null;
          const targetUser = normalizeStoryMentionUser(item);
          const mentionHandle = targetUser?.handle || (typeof item.content === 'string' ? item.content.replace(/^@+/, '') : 'user');
          const cleanDisplayContent = typeof item.content === 'string' && item.content.length > 0
            ? (item.content.startsWith('@') ? item.content : `@${item.content}`)
            : `@${mentionHandle}`;

          return (
            <TouchableOpacity
              key={item.id || `mention-${idx}`}
              style={[
                s.mentionBadge,
                {
                  left: item.x ?? 100,
                  top: item.y ?? 200,
                  transform: [{ scale: item.scale || 1 }, { rotate: `${item.rotation || 0}deg` }],
                }
              ]}
              activeOpacity={0.7}
              onPress={() => handleMentionPress(item)}
              onPressIn={handlePressIn}
              onPressOut={handlePressOut}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={`View @${mentionHandle}'s profile`}
              accessibilityHint="Navigates to mentioned user's profile"
            >
              <Text style={s.mentionBadgeText}>{cleanDisplayContent}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Header Overlay */}
      <View style={s.headerOverlay}>
        {/* Progress Bars */}
        <View style={s.progressRow}>
          {currentGroup.stories.map((_: any, i: number) => {
            const isActive = i === currentStoryIndex;
            const isPast = i < currentStoryIndex;
            return (
              <View key={i} style={s.progressTrack}>
                <Animated.View style={[
                  s.progressFill, 
                  { 
                    width: isPast ? '100%' : isActive ? progressAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: ['0%', '100%']
                    }) : '0%' 
                  }
                ]} />
              </View>
            );
          })}
        </View>

        {/* User Info & Close */}
        <View style={s.userInfoRow}>
          <TouchableOpacity
            style={s.userInfoLeft}
            activeOpacity={0.7}
            onPress={handleAuthorPress}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={`View ${currentGroup?.user?.name || 'author'}'s profile`}
            accessibilityHint="Navigates to author profile"
          >
            <View style={[s.avatar, { overflow: 'hidden' }]}>
              {currentGroup.user.avatar ? (
                <Image source={{ uri: getMediaUrl(currentGroup.user.avatar) }} style={{ width: '100%', height: '100%' }} />
              ) : (
                <Text style={s.avatarText}>{initials(currentGroup.user.name)}</Text>
              )}
            </View>
            <View>
              <Text style={s.userName}>{currentGroup.user.name}</Text>
              <Text style={s.timeAgo}>{timeAgo(currentStory.createdAt)}</Text>
            </View>
          </TouchableOpacity>
          <View style={s.headerActions}>
            {isOwn && (
              <TouchableOpacity style={s.actionBtn} onPress={handleDeleteStory}>
                <MaterialIcons name="delete" size={24} color="#fff" />
              </TouchableOpacity>
            )}
            <TouchableOpacity style={s.actionBtn} onPress={() => router.back()}>
              <MaterialIcons name="close" size={28} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Footer Overlay */}
      <View style={s.footerOverlay}>
        {isOwn ? (
          <TouchableOpacity 
            style={s.viewsBtn} 
            onPress={() => {
              isPausedRef.current = true;
              progressAnim.stopAnimation();
              setShowViewersModal(true);
            }}
            activeOpacity={0.7}
          >
            <MaterialIcons name="visibility" size={20} color="#fff" />
            <Text style={s.viewsText}>
              {typeof currentStory?.viewsCount === 'number'
                ? currentStory.viewsCount
                : (Array.isArray(currentStory?.views)
                  ? currentStory.views.length
                  : (Array.isArray(currentStory?.viewedBy) ? currentStory.viewedBy.length : 0))} views
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={s.replyRow}>
            <TextInput
              value={replyText}
              onChangeText={setReplyText}
              onFocus={handlePressIn}
              onBlur={handlePressOut}
              placeholder="Send message..."
              placeholderTextColor="rgba(255,255,255,0.7)"
              style={s.replyInput}
              onSubmitEditing={handleSendReply}
              returnKeyType="send"
            />
            <TouchableOpacity onPress={handleLike} style={{ alignItems: 'center' }}>
              <MaterialIcons
                name={likedStories.has(currentStory._id) ? 'favorite' : 'favorite-border'}
                size={32}
                color={likedStories.has(currentStory._id) ? '#ef4444' : '#fff'}
              />
              {(likeCounts[currentStory._id] || 0) > 0 && (
                <Text style={{ color: '#fff', fontSize: 10 }}>{likeCounts[currentStory._id]}</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity onPress={handleSendReply}>
              <MaterialIcons name="send" size={28} color={replyText.trim() ? '#3b82f6' : '#fff'} />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Story Viewers Bottom Sheet Modal */}
      <StoryViewersModal
        visible={showViewersModal}
        storyId={currentStory?._id}
        onClose={() => {
          setShowViewersModal(false);
          isPausedRef.current = false;
          handlePressOut();
        }}
        onNavigate={() => {
          setShowViewersModal(false);
          isPausedRef.current = true;
          progressAnim.stopAnimation();
          isNavigatedToProfileRef.current = true;
        }}
      />

    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' },
  mediaContainer: { width: '100%', height: '100%', position: 'absolute' },
  textStoryBg: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  textStoryText: { fontSize: 32, fontWeight: 'bold', textAlign: 'center' },
  mediaImage: { width: '100%', height: '100%' },
  captionOverlay: {
    position: 'absolute', bottom: 100, left: 20, right: 20,
    backgroundColor: 'rgba(0,0,0,0.4)', padding: 10, borderRadius: 10
  },
  captionText: { color: '#fff', fontSize: 18, textAlign: 'center', fontWeight: 'bold' },

  tapZones: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row', zIndex: 10 },
  tapLeft: { flex: 1 },
  tapRight: { flex: 2 }, // Make right tap zone larger for easier forward progression

  headerOverlay: { position: 'absolute', top: 50, left: 0, right: 0, paddingHorizontal: 10, zIndex: 20 },
  progressRow: { flexDirection: 'row', gap: 4, marginBottom: 16 },
  progressTrack: { flex: 1, height: 3, backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 2, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#fff' },
  userInfoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  userInfoLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' },
  avatarText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  userName: { color: '#fff', fontWeight: 'bold', fontSize: 14, textShadowColor: 'rgba(0,0,0,0.5)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  timeAgo: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
  headerActions: { flexDirection: 'row', gap: 10 },
  actionBtn: { padding: 4 },

  footerOverlay: { position: 'absolute', bottom: 40, left: 0, right: 0, paddingHorizontal: 16, zIndex: 20 },
  viewsBtn: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.2)', paddingVertical: 10, paddingHorizontal: 20, borderRadius: 20 },
  viewsText: { color: '#fff', fontWeight: 'bold' },
  replyRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  replyInput: { flex: 1, height: 48, borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)', paddingHorizontal: 20, color: '#fff', fontSize: 16 },
  interactiveOverlaysLayer: {
    zIndex: 15,
  },
  mentionBadge: {
    position: 'absolute',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#60a5fa',
  },
  mentionBadgeText: {
    color: '#60a5fa',
    fontSize: 16,
    fontWeight: 'bold',
  },
});
