import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Modal, FlatList,
  SafeAreaView, Platform, StatusBar, Image, RefreshControl
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSelector, useDispatch } from 'react-redux';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { fetchFeed, toggleLike, postRemoved } from '../../src/features/post/postSlice';
import { logout } from '../../src/features/auth/authSlice';
import { removeSecureItem } from '../../src/core/storage/secureStore';
import { socketClient } from '../../src/core/socket/socketClient';
import { axiosClient, performCoordinatedLogout } from '../../src/core/api/axiosClient';
import { ENDPOINTS, SOCKET_SERVER_URL } from '../../src/core/api/endpoints';
import { usePresence } from '../../src/hooks/usePresence';
import CommentsModal from '../../src/components/post/CommentsModal';
import PostOptionsModal from '../../src/components/post/PostOptionsModal';
import ReportPostModal from '../../src/components/post/ReportPostModal';
import * as ImagePicker from 'expo-image-picker';
import { uploadMedia } from '../../src/core/api/uploadMedia';
import { useTheme } from '../../src/hooks/useTheme';
import { useToast } from '../../src/context/ToastContext';
import { ModalWrapper } from '../../src/components/ui/ModalWrapper';

import { Video, ResizeMode } from 'expo-av';
import { getMediaUrl } from '../../src/utils/mediaUtils';
import { PostSkeleton } from '../../src/components/ui/PostSkeleton';
import GlobalSearchModal from '../../src/components/search/GlobalSearchModal';
import { FeedVideoPlayer } from '../../src/components/post/FeedVideoPlayer';
import { MediaLightboxModal, LightboxMediaItem } from '../../src/components/ui/MediaLightboxModal';

export default function HomeScreen() {
  const router = useRouter();
  const dispatch = useDispatch<any>();
  const { isDark, colors } = useTheme();
  const { showSuccess, showError, showInfo } = useToast();
  const authUser = useSelector((state: any) => state.auth.user);
  const { feed, isLoading: feedLoading } = useSelector((state: any) => state.post);
  const unreadCount = useSelector((state: any) => state.notification?.unreadCount || 0);

  const [refreshing, setRefreshing] = useState(false);
  const [activeUsers, setActiveUsers] = useState<any[]>([]);
  const [searchModalVisible, setSearchModalVisible] = useState(false);
  const [showMoreDrawer, setShowMoreDrawer] = useState(false);
  const [showActiveUsersModal, setShowActiveUsersModal] = useState(false);
  const [showCreatePostModal, setShowCreatePostModal] = useState(false);
  const [selectedPostForComments, setSelectedPostForComments] = useState<any>(null);
  const [selectedPostForOptions, setSelectedPostForOptions] = useState<any>(null);
  const [reportPostId, setReportPostId] = useState<string | null>(null);
  const [selectedAvatarModalUrl, setSelectedAvatarModalUrl] = useState<string | null>(null);
  const [postContent, setPostContent] = useState('');
  const [postMediaUri, setPostMediaUri] = useState<string | null>(null);
  const [isPosting, setIsPosting] = useState(false);
  const [storyGroups, setStoryGroups] = useState<any[]>([]);
  const { isOnline } = usePresence();

  // Active Frame Video & Lightbox
  const [activeVisiblePostId, setActiveVisiblePostId] = useState<string | null>(null);
  const [lightboxMedia, setLightboxMedia] = useState<LightboxMediaItem | null>(null);

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 50,
    waitForInteraction: false,
  }).current;

  const onViewableItemsChanged = useRef(({ viewableItems }: any) => {
    if (viewableItems && viewableItems.length > 0) {
      const first = viewableItems[0];
      if (first?.item) {
        setActiveVisiblePostId(first.item.id || first.item._id || null);
      }
    }
  }).current;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        dispatch(fetchFeed()).unwrap().catch(() => {}),
        fetchStories()
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const handlePickPostMedia = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      showError('Camera roll access needed');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      quality: 0.8,
    });
    if (!result.canceled && result.assets && result.assets.length > 0) {
      setPostMediaUri(result.assets[0].uri);
    }
  };

  const handleCreatePost = async () => {
    if (!postContent.trim() && !postMediaUri) return;
    setIsPosting(true);
    try {
      let mediaUrl = null;
      let mediaType = undefined;
      
      if (postMediaUri) {
        const response = await uploadMedia(postMediaUri);
        mediaUrl = response?.data?.url || response?.fileUrl || response?.url || response?.filePath || response;
        mediaType = postMediaUri.toLowerCase().endsWith('.mp4') || postMediaUri.toLowerCase().endsWith('.mov') ? 'video' : 'image';
      }

      await axiosClient.post(ENDPOINTS.POSTS.CREATE, {
        content: postContent,
        mediaUrl,
        mediaType
      });

      setPostContent('');
      setPostMediaUri(null);
      setShowCreatePostModal(false);
      dispatch(fetchFeed());
      showSuccess('Post created successfully');
    } catch (err: any) {
      showError(err?.message || 'Failed to create post');
    } finally {
      setIsPosting(false);
    }
  };

  const fetchStories = async () => {
    try {
      const response = await axiosClient.get(ENDPOINTS.STORIES.GET_ALL);
      const storiesData = response.data?.stories || response.data?.data?.stories || [];
      if (Array.isArray(storiesData)) {
        const groups: any[] = [];
        storiesData.forEach((st: any) => {
          if (!st?.user?._id) return;
          let group = groups.find(g => g.user._id === st.user._id);
          if (!group) {
            group = { user: st.user, stories: [] };
            groups.push(group);
          }
          group.stories.push(st);
        });
        setStoryGroups(groups);
      } else {
        setStoryGroups([]);
      }
    } catch (err) {
      console.error('Failed to fetch stories', err);
    }
  };

  // Refresh stories every time this screen comes into focus (e.g. after creating a story)
  useFocusEffect(
    React.useCallback(() => { fetchStories(); }, [])
  );

  const onlineUsersMap = useSelector((state: any) => state.presence?.onlineUsers || {});

  useEffect(() => {
    dispatch(fetchFeed());
    
    // Build active users list including all online platform users & self
    const loadActiveUsers = async () => {
      const userMap = new Map<string, any>();

      if (authUser) {
        userMap.set(authUser._id, {
          id: authUser._id,
          name: `${authUser.name || 'You'} (You)`,
          avatar: authUser.avatar,
          status: 'online',
          isSelf: true
        });
      }

      // 1. Fetch global online users on the server
      try {
        const res = await axiosClient.get('/online-users');
        const users = res.data?.users || res.data?.data?.users || [];
        if (Array.isArray(users)) {
          users.forEach((u: any) => {
            if (u._id && u._id !== authUser?._id) {
              userMap.set(u._id, {
                id: u._id,
                name: u.name || u.handle || u.email?.split('@')[0] || 'User',
                avatar: u.avatar,
                status: 'online'
              });
            }
          });
        }
      } catch (err) {
        // ignore
      }

      // 2. Fetch friends list
      try {
        const res = await axiosClient.get(ENDPOINTS.FRIENDS.ALL);
        const friends = res.data?.friends || res.data?.data || res.data || [];
        if (Array.isArray(friends)) {
          friends.forEach((f: any) => {
            const friendUser = f.friend || f;
            if (friendUser?._id && friendUser._id !== authUser?._id) {
              const isFriendOnline = onlineUsersMap[friendUser._id] === 'online' || friendUser.isOnline;
              if (isFriendOnline && !userMap.has(friendUser._id)) {
                userMap.set(friendUser._id, {
                  id: friendUser._id,
                  name: friendUser.name || friendUser.username || 'Friend',
                  avatar: friendUser.avatar,
                  status: 'online'
                });
              }
            }
          });
        }
      } catch (err) {
        // ignore
      }

      setActiveUsers(Array.from(userMap.values()));
    };

    loadActiveUsers();

    const socket = socketClient.getSocket();
    if (socket) {
      const onPresenceUpdate = () => { loadActiveUsers(); };
      const onPostDeleted = (data: { postId: string }) => {
        if (data?.postId) dispatch(postRemoved(data.postId));
      };
      const onPostArchived = (data: { postId: string }) => {
        if (data?.postId) dispatch(postRemoved(data.postId));
      };

      socket.on('presence:update', onPresenceUpdate);
      socket.on('presence:friend-online', onPresenceUpdate);
      socket.on('presence:friend-offline', onPresenceUpdate);
      socket.on('post:deleted', onPostDeleted);
      socket.on('post:archived', onPostArchived);

      return () => {
        socket.off('presence:update', onPresenceUpdate);
        socket.off('presence:friend-online', onPresenceUpdate);
        socket.off('presence:friend-offline', onPresenceUpdate);
        socket.off('post:deleted', onPostDeleted);
        socket.off('post:archived', onPostArchived);
      };
    }
  }, [dispatch, authUser?._id, JSON.stringify(onlineUsersMap)]);

  const initials = (name: string) => name ? name.substring(0, 2).toUpperCase() : 'JB';

  const handleLogout = async () => {
    await performCoordinatedLogout(() => dispatch(logout()));
    router.replace('/(auth)/login' as any);
  };

  const MORE_SERVICES = [
    { icon: 'videocam', label: 'Meetings', color: '#3b82f6', bg: 'rgba(59,130,246,0.15)', route: '/(tabs)/meetings' },
    { icon: 'mic', label: 'Voice Rooms', color: '#22c55e', bg: 'rgba(34,197,94,0.15)', route: '/(tabs)/voice' },
    { icon: 'favorite', label: 'Dating', color: '#ec4899', bg: 'rgba(236,72,153,0.15)', route: '/(tabs)/dating' },
    { icon: 'auto-awesome', label: 'Stories', color: '#a855f7', bg: 'rgba(168,85,247,0.15)', route: '/(tabs)/index' },
    { icon: 'movie', label: 'Vlogs', color: '#f43f5e', bg: 'rgba(244,63,94,0.15)', route: '/(tabs)/vlogging' },
    { icon: 'diversity-3', label: 'Groups', color: '#6366f1', bg: 'rgba(99,102,241,0.15)', route: '/(tabs)/communities' },
    { icon: 'person-add', label: 'Friends', color: '#14b8a6', bg: 'rgba(20,184,166,0.15)', route: '/(tabs)/chats' },
    { icon: 'event', label: 'Events', color: '#f59e0b', bg: 'rgba(245,158,11,0.15)', route: '/(tabs)/events' },
    { icon: 'storefront', label: 'Business', color: '#0ea5e9', bg: 'rgba(14,165,233,0.15)', route: '/(tabs)/business' },
    { icon: 'settings', label: 'Settings', color: '#94a3b8', bg: 'rgba(148,163,184,0.15)', route: '/settings' },
  ];

  return (
    <SafeAreaView style={[s.root, { backgroundColor: colors.bg }]}>
      <StatusBar barStyle={colors.statusBar} />
      <View style={[s.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.headerBorder }]}>
        {/* User info */}
        <View style={s.userRow}>
          <View style={s.avatarWrap}>
            <View style={s.avatar}>
              {authUser?.avatar ? (
                <Image source={{ uri: getMediaUrl(authUser.avatar.url || authUser.avatar) }} style={{ width: '100%', height: '100%', borderRadius: 20 }} />
              ) : (
                <Text style={s.avatarText}>{initials(authUser?.name || 'JB')}</Text>
              )}
            </View>
            <View style={s.presenceDot} />
          </View>
          <View>
            <Text style={[s.userName, { color: colors.textPrimary }]}>{authUser?.name || 'James Beka'}</Text>
            <Text style={s.onlineBadge}>● Online</Text>
          </View>
        </View>
        {/* Header Actions */}
        <View style={s.headerActions}>
          <TouchableOpacity style={[s.iconBtn, { backgroundColor: colors.iconBg, borderColor: colors.cardBorder }]} onPress={handleLogout} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} activeOpacity={0.7}>
            <Feather name="log-out" size={18} color={colors.iconColor} />
          </TouchableOpacity>
          <TouchableOpacity style={[s.iconBtn, { backgroundColor: colors.iconBg, borderColor: colors.cardBorder }]} onPress={() => router.push('/(tabs)/notifications' as any)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} activeOpacity={0.7}>
            <MaterialIcons name="notifications-none" size={20} color={colors.iconColor} />
            {unreadCount > 0 && <View style={s.notifDot} />}
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        data={feedLoading ? [] : feed}
        keyExtractor={(item) => item.id || item._id}
        contentContainerStyle={s.scroll}
        showsVerticalScrollIndicator={false}
        ListFooterComponent={<View style={{ height: 100 }} />}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={['#3b82f6']} tintColor="#3b82f6" />
        }
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        ListEmptyComponent={!feedLoading ? () => (
          <View style={[s.glassEmptyState, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
            <MaterialIcons name="dynamic-feed" size={44} color="#3b82f6" />
            <Text style={[s.emptyTitle, { color: colors.textPrimary }]}>No posts yet</Text>
            <Text style={[s.emptySubtitle, { color: colors.textMuted }]}>Be the first to share something with the community</Text>
            <TouchableOpacity style={s.emptyActionBtn} onPress={() => dispatch(fetchFeed())}>
              <MaterialIcons name="refresh" size={16} color="#ffffff" />
              <Text style={s.emptyActionText}>Refresh Feed</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        ListHeaderComponent={() => (
          <View style={{ gap: 12 }}>
            {/* Search Bar */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setSearchModalVisible(true)}
          style={[s.searchBar, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder }]}
        >
          <MaterialIcons name="search" size={18} color={colors.textMuted} />
          <Text style={[s.searchInput, { color: colors.textMuted, lineHeight: 18 }]}>
            Search users, posts, communities...
          </Text>
        </TouchableOpacity>

        {/* Stories Card */}
        <View style={[s.card, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
          <View style={s.cardHeader}>
            <View style={s.cardTitleRow}>
              <MaterialIcons name="auto-awesome" size={16} color="#a855f7" />
              <Text style={[s.cardTitle, { color: colors.textPrimary }]}>Stories</Text>
            </View>
            <TouchableOpacity onPress={() => router.push('/stories/viewer' as any)}>
              <Text style={s.linkText}>View All</Text>
            </TouchableOpacity>
          </View>
          
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16 }}>
            {/* Create Story (Always first) */}
            <TouchableOpacity 
              style={s.storyRow}
              onPress={() => router.push('/stories/create' as any)}
            >
              <View style={{ alignItems: 'center', gap: 4 }}>
                <View style={s.storyAvatarWrap}>
                  <View style={s.storyRing}>
                    <View style={s.storyAvatar}>
                      {authUser?.avatar ? (
                        <Image source={{ uri: getMediaUrl(authUser.avatar.url || authUser.avatar) }} style={{ width: '100%', height: '100%', borderRadius: 30 }} />
                      ) : (
                        <Text style={s.storyAvatarText}>{initials(authUser?.name || 'JB')}</Text>
                      )}
                    </View>
                  </View>
                  <View style={s.storyPlusBadge}>
                    <Text style={s.storyPlusText}>+</Text>
                  </View>
                </View>
                <Text style={s.storyUserName}>Your Story</Text>
              </View>
            </TouchableOpacity>

            {/* Other Users' Stories */}
            {storyGroups?.map((group: any, idx: number) => (
              <TouchableOpacity 
                key={idx}
                style={{ alignItems: 'center', gap: 4 }}
                onPress={() => router.push(`/stories/viewer?initialUserId=${group.user?._id}` as any)}
              >
                <View style={{ position: 'relative' }}>
                  <View style={{
                    width: 64, height: 64, borderRadius: 32,
                    borderWidth: 2, borderColor: '#ec4899',
                    justifyContent: 'center', alignItems: 'center', padding: 2
                  }}>
                    <View style={{ width: '100%', height: '100%', borderRadius: 30, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center', overflow: 'hidden' }}>
                      {group.user?.avatar ? (
                        <Image source={{ uri: getMediaUrl(group.user.avatar.url || group.user.avatar) }} style={{ width: '100%', height: '100%' }} />
                      ) : (
                        <Text style={s.storyAvatarText}>{initials(group.user?.name || 'U')}</Text>
                      )}
                    </View>
                  </View>
                  {isOnline(group.user?._id) && (
                    <View style={{ position: 'absolute', bottom: 2, right: 2, width: 12, height: 12, borderRadius: 6, backgroundColor: '#22c55e', borderWidth: 2, borderColor: '#090d16' }} />
                  )}
                </View>
                <Text style={s.storyUserName}>{group.user?.name || 'User'}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Active Users Card */}
        <View style={[s.card, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
          <View style={s.cardHeader}>
            <View style={s.cardTitleRow}>
              <MaterialIcons name="group" size={16} color="#22c55e" />
              <Text style={[s.cardTitle, { color: colors.textPrimary }]}>Active Users</Text>
              <View style={s.greenBadge}>
                <Text style={s.greenBadgeText}>{activeUsers.length}</Text>
              </View>
            </View>
            <TouchableOpacity onPress={() => setShowActiveUsersModal(true)}>
              <Text style={s.linkText}>See all</Text>
            </TouchableOpacity>
          </View>
          {activeUsers.length === 0 ? (
            <Text style={[s.emptyText, { color: colors.textMuted }]}>No users online right now</Text>
          ) : (
            activeUsers.slice(0, 3).map((u: any, i: number) => (
              <View key={u.id || i} style={[s.userListRow, { backgroundColor: colors.subCardBg }]}>
                <View style={s.userListLeft}>
                  <View style={[s.smallAvatar, { backgroundColor: '#0d9488', overflow: 'hidden' }]}>
                    {u.avatar ? (
                      <Image source={{ uri: getMediaUrl(u.avatar.url || u.avatar) }} style={{ width: '100%', height: '100%' }} />
                    ) : (
                      <Text style={s.smallAvatarText}>{initials(u.name || 'U')}</Text>
                    )}
                  </View>
                  <Text style={[s.userListName, { color: colors.textPrimary }]}>{u.name}</Text>
                </View>
                <Text style={s.onlineText}>Online</Text>
              </View>
            ))
          )}
        </View>

        {/* 2-Col Metrics Grid */}
        <View style={s.grid2}>
          <TouchableOpacity onPress={() => router.push('/(tabs)/communities' as any)} style={[s.card, s.gridCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
            <View style={s.cardTitleRow}>
              <Text style={[s.gridLabel, { color: colors.textSecondary }]}>Communities</Text>
              <MaterialIcons name="groups" size={14} color={colors.textMuted} />
            </View>
            <Text style={[s.gridNumber, { color: colors.textPrimary }]}>12</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push('/(tabs)/meetings' as any)} style={[s.card, s.gridCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
            <View style={s.cardTitleRow}>
              <Text style={[s.gridLabel, { color: colors.textSecondary }]}>Meetings</Text>
              <MaterialIcons name="videocam" size={14} color="#3b82f6" />
            </View>
            <Text style={s.gridLink}>Browse →</Text>
          </TouchableOpacity>
        </View>

        {/* Trending Now */}
        <View style={[s.card, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
          <View style={s.cardTitleRow}>
            <MaterialIcons name="trending-up" size={16} color="#f97316" />
            <Text style={[s.cardTitle, { color: colors.textPrimary }]}>Trending Now</Text>
          </View>
          <View style={s.tagRow}>
            {['#reactnative','#websocket','#locationhub'].map((t) => (
              <View key={t} style={[s.tag, { backgroundColor: colors.subCardBg }]}><Text style={[s.tagText, { color: colors.textSecondary }]}>{t}</Text></View>
            ))}
          </View>
        </View>

        {/* App Hub / Services */}
        <View style={[s.card, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
          <View style={s.cardTitleRow}>
            <MaterialIcons name="apps" size={16} color="#3b82f6" />
            <Text style={[s.cardTitle, { color: colors.textPrimary }]}>App Hub</Text>
          </View>
          <View style={s.servicesGrid}>
            <TouchableOpacity style={s.serviceItem} onPress={() => router.push('/(tabs)/voice' as any)}>
              <View style={[s.serviceIconBox, { backgroundColor: 'rgba(239, 68, 68, 0.15)' }]}>
                <MaterialIcons name="headset-mic" size={24} color="#ef4444" />
              </View>
              <Text style={[s.serviceLabel, { color: colors.textSecondary }]}>Voice Channels</Text>
            </TouchableOpacity>

            <TouchableOpacity style={s.serviceItem} onPress={() => router.push('/(tabs)/meetings' as any)}>
              <View style={[s.serviceIconBox, { backgroundColor: 'rgba(59, 130, 246, 0.15)' }]}>
                <MaterialIcons name="videocam" size={24} color="#3b82f6" />
              </View>
              <Text style={[s.serviceLabel, { color: colors.textSecondary }]}>Meetings</Text>
            </TouchableOpacity>

            <TouchableOpacity style={s.serviceItem} onPress={() => router.push('/(tabs)/communities' as any)}>
              <View style={[s.serviceIconBox, { backgroundColor: 'rgba(34, 197, 94, 0.15)' }]}>
                <MaterialIcons name="groups" size={24} color="#22c55e" />
              </View>
              <Text style={[s.serviceLabel, { color: colors.textSecondary }]}>Communities</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Live Feed */}
        <View style={s.cardHeader}>
          <View style={s.cardTitleRow}>
            <MaterialIcons name="dynamic-feed" size={16} color="#3b82f6" />
            <Text style={[s.cardTitle, { color: colors.textPrimary }]}>Live Feed</Text>
          </View>
        </View>

            {feedLoading && (
              <View style={{ marginTop: 12 }}>
                <PostSkeleton />
                <PostSkeleton />
                <PostSkeleton />
              </View>
            )}
          </View>
        )}
        renderItem={({ item: post }) => (
          <View style={[s.postCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
                <View style={s.postHead}>
                  <View style={s.userListLeft}>
                    <TouchableOpacity 
                      onPress={() => {
                        const avatarPath = post.author?.avatar?.url || post.author?.avatar;
                        if (avatarPath) setSelectedAvatarModalUrl(getMediaUrl(avatarPath));
                      }}
                    >
                      <View style={[s.smallAvatar, { backgroundColor: '#3b82f6', overflow: 'hidden' }]}>
                        {post.author?.avatar ? (
                          <Image source={{ uri: getMediaUrl(post.author.avatar.url || post.author.avatar) }} style={{ width: '100%', height: '100%' }} />
                        ) : (
                          <Text style={s.smallAvatarText}>
                            {post.author?.name ? initials(post.author.name) : 'U'}
                          </Text>
                        )}
                      </View>
                    </TouchableOpacity>
                    <TouchableOpacity 
                      onPress={() => {
                        const targetId = post.author?._id || post.author?.id;
                        if (targetId) router.push(`/(tabs)/profile/${targetId}` as any);
                      }}
                    >
                      <Text style={[s.userListName, { color: colors.textPrimary }]}>{post.author?.name || post.author?.displayName || post.author?.username || (post.author?.handle ? `@${post.author.handle.replace(/^@+/, '')}` : 'User')}</Text>
                      <Text style={[s.postTime, { color: colors.textMuted }]}>{post.createdAt ? new Date(post.createdAt).toLocaleDateString() : ''}</Text>
                    </TouchableOpacity>
                  </View>
                  <TouchableOpacity
                    onPress={() => setSelectedPostForOptions(post)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    activeOpacity={0.7}
                  >
                    <Feather name="more-horizontal" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>
                {post.content ? <Text style={[s.postBody, { color: colors.textSecondary }]}>{post.content}</Text> : null}
                
                {/* Media rendering (Photos & Videos) */}
                {(() => {
                  const mediaList = (post.media && post.media.length > 0)
                    ? post.media
                    : (post.attachments && post.attachments.length > 0)
                    ? post.attachments
                    : (post.images && post.images.length > 0)
                    ? post.images
                    : (post.mediaUrl ? [{ url: post.mediaUrl, type: post.mediaType || (post.mediaUrl.match(/\.(mp4|mov|webm|avi)$/i) ? 'video' : 'image') }] 
                    : (post.image ? [{ url: post.image, type: 'image' }] : []));
                  
                  if (mediaList.length === 0) return null;

                  return (
                    <View style={{ marginTop: 8, borderRadius: 12, overflow: 'hidden', gap: 8 }}>
                      {mediaList.map((mItem: any, idx: number) => {
                        const rawUrl = typeof mItem === 'string' ? mItem : (mItem.url || mItem.filePath || mItem.path || '');
                        const mediaSrc = getMediaUrl(rawUrl);
                        const isVideo = mItem.type === 'video' || (typeof rawUrl === 'string' && rawUrl.match(/\.(mp4|mov|webm|avi|mkv)$/i));
                        
                        if (isVideo) {
                          return (
                            <FeedVideoPlayer
                              key={idx}
                              uri={mediaSrc}
                              isActive={activeVisiblePostId === (post.id || post._id)}
                              onPress={() => setLightboxMedia({
                                url: mediaSrc,
                                type: 'video',
                                authorName: post.author?.name || 'Video Post',
                                caption: post.content
                              })}
                            />
                          );
                        } else {
                          return (
                            <TouchableOpacity
                              key={idx}
                              activeOpacity={0.9}
                              onPress={() => setLightboxMedia({
                                url: mediaSrc,
                                type: 'image',
                                authorName: post.author?.name || 'Photo Post',
                                caption: post.content
                              })}
                            >
                              <Image
                                source={{ uri: mediaSrc }}
                                style={{ width: '100%', height: 240, borderRadius: 12, resizeMode: 'cover' as const }}
                              />
                            </TouchableOpacity>
                          );
                        }
                      })}
                    </View>
                  );
                })()}

                {(() => {
                  const liked = post?.isLiked || (Array.isArray(post?.likes) && authUser?._id ? post.likes.some((id: any) => id === authUser._id || id?._id === authUser._id || String(id) === String(authUser._id)) : false);
                  const count = typeof post?.likesCount === 'number' ? post.likesCount : (typeof post?.likeCount === 'number' ? post.likeCount : (Array.isArray(post?.likes) ? post.likes.length : (typeof post?.likes === 'number' ? post.likes : 0)));
                  const commentsCount = typeof post?.commentsCount === 'number' ? post.commentsCount : (typeof post?.commentCount === 'number' ? post.commentCount : (Array.isArray(post?.comments) ? post.comments.length : (typeof post?.comments === 'number' ? post.comments : 0)));

                  return (
                    <View style={s.postActions}>
                      <TouchableOpacity 
                        style={s.postActionBtn}
                        onPress={() => dispatch(toggleLike(post.id || post._id))}
                      >
                        <Feather 
                          name="heart" 
                          size={14} 
                          color={liked ? '#ef4444' : colors.textMuted} 
                        />
                        <Text style={[s.postActionText, { color: colors.textSecondary }, liked && { color: '#ef4444' }]}>
                          {count}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity 
                        style={s.postActionBtn}
                        onPress={() => setSelectedPostForComments(post)}
                      >
                        <Feather name="message-circle" size={14} color={colors.textMuted} />
                        <Text style={[s.postActionText, { color: colors.textSecondary }]}>{commentsCount}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={s.postActionBtn}>
                        <Feather name="share-2" size={14} color={colors.textMuted} />
                      </TouchableOpacity>
                    </View>
                  );
                })()}
              </View>
            )}
      />

      {/* Floating Create Post Button */}
      <TouchableOpacity 
        style={s.fab} 
        onPress={() => setShowCreatePostModal(true)}
      >
        <MaterialIcons name="add" size={18} color="#ffffff" />
        <Text style={s.fabText}>Create Post</Text>
      </TouchableOpacity>

      {/* Large Avatar Circle Preview Modal */}
      <Modal visible={!!selectedAvatarModalUrl} transparent animationType="fade" onRequestClose={() => setSelectedAvatarModalUrl(null)}>
        <TouchableOpacity style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center' }} activeOpacity={1} onPress={() => setSelectedAvatarModalUrl(null)}>
          <View style={{ width: 260, height: 260, borderRadius: 130, borderWidth: 4, borderColor: '#3b82f6', overflow: 'hidden', backgroundColor: '#1e293b' }}>
            {selectedAvatarModalUrl && (
              <Image source={{ uri: selectedAvatarModalUrl }} style={{ width: '100%', height: '100%' }} />
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Create Post Modal */}
      <ModalWrapper
        visible={showCreatePostModal}
        onClose={() => setShowCreatePostModal(false)}
        title="Create Post"
        position="bottom"
      >
        <TextInput 
          style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)', color: colors.textPrimary, padding: 12, borderRadius: 12, height: 100, textAlignVertical: 'top' }}
          placeholder="What's on your mind?"
          placeholderTextColor={colors.textMuted}
          multiline
          value={postContent}
          onChangeText={setPostContent}
        />
        
        {postMediaUri && (
          <View style={{ position: 'relative', marginTop: 10 }}>
            <Image source={{ uri: postMediaUri }} style={{ width: '100%', height: 200, borderRadius: 12, resizeMode: 'cover' }} />
            <TouchableOpacity 
              style={{ position: 'absolute', top: 10, right: 10, backgroundColor: 'rgba(0,0,0,0.5)', padding: 6, borderRadius: 16 }}
              onPress={() => setPostMediaUri(null)}
            >
               <MaterialIcons name="close" size={16} color="#fff" />
            </TouchableOpacity>
          </View>
        )}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
           <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8 }} onPress={handlePickPostMedia}>
             <MaterialIcons name="image" size={24} color="#3b82f6" />
             <Text style={{ color: '#3b82f6', fontWeight: 'bold' }}>Photo/Video</Text>
           </TouchableOpacity>
           <TouchableOpacity 
              style={{ backgroundColor: '#3b82f6', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12, opacity: isPosting ? 0.7 : 1 }}
              onPress={handleCreatePost}
              disabled={isPosting}
           >
              {isPosting ? <ActivityIndicator size="small" color="#fff" /> : <Text style={{ color: '#fff', fontWeight: 'bold' }}>Post</Text>}
           </TouchableOpacity>
        </View>
      </ModalWrapper>

      {/* Active Users Modal */}
      <ModalWrapper
        visible={showActiveUsersModal}
        onClose={() => setShowActiveUsersModal(false)}
        title="Active Users Online"
        position="center"
      >
        {activeUsers.length === 0 ? (
          <Text style={s.emptyText}>No users currently online.</Text>
        ) : (
          <FlatList
            data={activeUsers}
            style={{ maxHeight: 300 }}
            keyExtractor={(item, i) => item.id || String(i)}
            renderItem={({ item }) => {
              const avatarRaw = typeof item.avatar === 'string' ? item.avatar : item.avatar?.url;
              const isAvatarImage = Boolean(avatarRaw && (avatarRaw.startsWith('http') || avatarRaw.startsWith('/') || avatarRaw.includes('avatar') || avatarRaw.includes('.png') || avatarRaw.includes('.jpg') || avatarRaw.includes('.jpeg')));
              return (
                <View style={[s.userListRow, { marginBottom: 10 }]}>
                  <View style={s.userListLeft}>
                    <View style={[s.smallAvatar, { backgroundColor: '#0d9488', overflow: 'hidden' }]}>
                      {isAvatarImage ? (
                        <Image source={{ uri: getMediaUrl(avatarRaw) }} style={{ width: '100%', height: '100%', borderRadius: 16 }} resizeMode="cover" />
                      ) : (
                        <Text style={s.smallAvatarText}>{initials(item.name || 'U')}</Text>
                      )}
                    </View>
                    <View>
                      <Text style={s.userListName}>{item.name}</Text>
                      <Text style={s.postTime}>{item.handle ? (item.handle.startsWith('@') ? item.handle : `@${item.handle}`) : (item.email || '')}</Text>
                    </View>
                  </View>
                  <View style={s.onlinePill}><Text style={s.onlinePillText}>● Online</Text></View>
                </View>
              );
            }}
          />
        )}
      </ModalWrapper>

      {selectedPostForComments && (
        <CommentsModal 
          visible={!!selectedPostForComments} 
          postId={selectedPostForComments.id || selectedPostForComments._id} 
          onClose={() => setSelectedPostForComments(null)} 
        />
      )}

      {/* Post Options Modal (3-Dot Action Sheet) */}
      <PostOptionsModal
        visible={!!selectedPostForOptions}
        post={selectedPostForOptions}
        currentUserId={authUser?._id || authUser?.id || authUser?.handle}
        onClose={() => setSelectedPostForOptions(null)}
        onPostDeleted={(postId) => dispatch(postRemoved(postId))}
        onPostArchived={(postId) => dispatch(postRemoved(postId))}
        onPostHidden={(postId) => dispatch(postRemoved(postId))}
        onOpenReportModal={(postId) => setReportPostId(postId)}
      />

      {/* Report Post Modal */}
      <ReportPostModal
        visible={!!reportPostId}
        postId={reportPostId}
        onClose={() => setReportPostId(null)}
      />

      {/* More Services Drawer */}
      <ModalWrapper
        visible={showMoreDrawer}
        onClose={() => setShowMoreDrawer(false)}
        title="All Workspace Services"
        position="bottom"
      >
        <View style={s.servicesGrid}>
          {MORE_SERVICES.map((svc) => (
            <TouchableOpacity
              key={svc.label}
              style={s.serviceItem}
              onPress={() => {
                setShowMoreDrawer(false);
                const activeRoutes = ['/(tabs)/communities', '/(tabs)/chats', '/(tabs)/vlogging']; // Add known working tabs
                if (activeRoutes.includes(svc.route)) {
                  router.push(svc.route as any);
                } else {
                  showInfo(`${svc.label} is under construction`);
                }
              }}
            >
              <View style={[s.serviceIconBox, { backgroundColor: svc.bg }]}>
                <MaterialIcons name={svc.icon as any} size={22} color={svc.color} />
              </View>
              <Text style={s.serviceLabel}>{svc.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ModalWrapper>

      {/* Global Search Modal */}
      <GlobalSearchModal
        visible={searchModalVisible}
        onClose={() => setSearchModalVisible(false)}
      />

      {/* Media Lightbox with Zoom */}
      <MediaLightboxModal
        visible={!!lightboxMedia}
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
      />
    </SafeAreaView>
  );
}

const GLASS = {
  backgroundColor: 'rgba(15, 23, 42, 0.75)',
  borderWidth: 1,
  borderColor: 'rgba(255, 255, 255, 0.1)',
};

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingBottom: 14,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 6 : 10,
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatarWrap: { position: 'relative' },
  avatar: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#1d4ed8', alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontWeight: 'bold', fontSize: 13 },
  presenceDot: {
    position: 'absolute', bottom: 0, right: 0,
    width: 10, height: 10, borderRadius: 5,
    backgroundColor: '#22c55e', borderWidth: 2, borderColor: '#090d16',
  },
  userName: { fontSize: 14, fontWeight: 'bold', color: '#ffffff' },
  onlineBadge: { fontSize: 10, color: '#22c55e', fontWeight: '600' },
  headerActions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  iconBtn: {
    width: 36, height: 36, borderRadius: 18,
    ...GLASS, alignItems: 'center', justifyContent: 'center',
  },
  notifDot: {
    position: 'absolute', top: 6, right: 6,
    width: 7, height: 7, borderRadius: 4, backgroundColor: '#f43f5e',
  },
  scroll: { padding: 16, gap: 12 },
  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    ...GLASS, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10,
  },
  searchInput: { flex: 1, color: '#ffffff', fontSize: 12 },
  card: { ...GLASS, borderRadius: 20, padding: 16, gap: 12 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardTitle: { fontSize: 13, fontWeight: 'bold', color: '#ffffff' },
  linkText: { fontSize: 11, color: '#60a5fa', fontWeight: '600' },
  greenBadge: {
    backgroundColor: 'rgba(34,197,94,0.2)', borderRadius: 10,
    paddingHorizontal: 8, paddingVertical: 2,
  },
  greenBadgeText: { fontSize: 10, color: '#22c55e', fontWeight: 'bold' },
  storyRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  storyAvatarWrap: { position: 'relative' },
  storyRing: {
    width: 52, height: 52, borderRadius: 26, padding: 2,
    backgroundColor: 'transparent',
    borderWidth: 2, borderColor: '#3b82f6',
    alignItems: 'center', justifyContent: 'center',
  },
  storyAvatar: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: '#1d4ed8', alignItems: 'center', justifyContent: 'center',
  },
  storyAvatarText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  storyPlusBadge: {
    position: 'absolute', bottom: -2, right: -2,
    width: 18, height: 18, borderRadius: 9,
    backgroundColor: '#3b82f6', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: '#090d16',
  },
  storyPlusText: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
  storyUserName: { fontSize: 12, fontWeight: 'bold', color: '#e2e8f0' },
  storySubText: { fontSize: 10, color: '#64748b' },
  userListRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14, padding: 10,
  },
  userListLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  smallAvatar: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  smallAvatarText: { color: '#fff', fontWeight: 'bold', fontSize: 11 },
  userListName: { fontSize: 12, fontWeight: '600', color: '#e2e8f0' },
  onlineText: { fontSize: 10, color: '#22c55e', fontWeight: 'bold' },
  emptyText: { color: '#475569', fontSize: 12, textAlign: 'center', paddingVertical: 8 },
  glassEmptyState: {
    ...GLASS,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginTop: 10,
  },
  emptyTitle: { color: '#f8fafc', fontSize: 16, fontWeight: 'bold' },
  emptySubtitle: { color: '#94a3b8', fontSize: 13, textAlign: 'center', marginBottom: 8 },
  emptyActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#3b82f6',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  emptyActionText: { color: '#ffffff', fontSize: 13, fontWeight: 'bold' },
  grid2: { flexDirection: 'row', gap: 12 },
  gridCard: { flex: 1, gap: 6 },
  gridLabel: { fontSize: 11, color: '#64748b', fontWeight: '600' },
  gridNumber: { fontSize: 22, fontWeight: 'bold', color: '#ffffff' },
  gridLink: { fontSize: 13, fontWeight: 'bold', color: '#60a5fa' },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: {
    backgroundColor: 'rgba(59,130,246,0.15)', borderRadius: 10,
    paddingHorizontal: 10, paddingVertical: 4,
    borderWidth: 1, borderColor: 'rgba(59,130,246,0.3)',
  },
  tagText: { fontSize: 10, color: '#60a5fa', fontWeight: 'bold' },
  postCard: { ...GLASS, borderRadius: 20, padding: 14, gap: 10 },
  postHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  postTime: { fontSize: 10, color: '#475569' },
  postBody: { color: '#cbd5e1', fontSize: 13, lineHeight: 20 },
  postActions: {
    flexDirection: 'row', gap: 20,
    borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.07)', paddingTop: 10,
  },
  postActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  postActionText: { color: '#64748b', fontSize: 12 },
  fab: {
    position: 'absolute', bottom: 90, right: 18,
    backgroundColor: '#0d59f2', borderRadius: 24,
    paddingHorizontal: 18, paddingVertical: 12,
    flexDirection: 'row', alignItems: 'center', gap: 6,
    shadowColor: '#0d59f2', shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.5, shadowRadius: 12, elevation: 8,
  },
  fabText: { color: '#ffffff', fontWeight: 'bold', fontSize: 13 },
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#0f172a', borderTopLeftRadius: 28, borderTopRightRadius: 28,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    padding: 20, gap: 16, maxHeight: '75%',
  },
  drawerCard: {
    backgroundColor: '#0f172a', borderTopLeftRadius: 28, borderTopRightRadius: 28,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    padding: 20, gap: 16,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 15, fontWeight: 'bold', color: '#ffffff' },
  onlinePill: {
    backgroundColor: 'rgba(34,197,94,0.15)', borderRadius: 10,
    paddingHorizontal: 8, paddingVertical: 3,
  },
  onlinePillText: { fontSize: 10, color: '#22c55e', fontWeight: 'bold' },
  servicesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  serviceItem: { width: '30%', alignItems: 'center', gap: 6, paddingVertical: 8 },
  serviceIconBox: {
    width: 48, height: 48, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
  },
  serviceLabel: { fontSize: 10, fontWeight: '600', color: '#cbd5e1', textAlign: 'center' },
});
