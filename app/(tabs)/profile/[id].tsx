import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Platform, Alert, SafeAreaView, Modal, ScrollView, Share, TextInput, StatusBar, BackHandler } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../../src/store';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialIcons, Feather, Ionicons } from '@expo/vector-icons';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS, SOCKET_SERVER_URL } from '../../../src/core/api/endpoints';
import { updateUser } from '../../../src/features/auth/authSlice';
import CommentsModal from '../../../src/components/post/CommentsModal';
import PostOptionsModal from '../../../src/components/post/PostOptionsModal';
import { FeedVideoPlayer } from '../../../src/components/post/FeedVideoPlayer';
import { MediaLightboxModal, LightboxMediaItem } from '../../../src/components/ui/MediaLightboxModal';
import * as ImagePicker from 'expo-image-picker';
import { uploadMedia } from '../../../src/core/api/uploadMedia';
import SynergyBadge from '../../../src/components/SynergyBadge';
import { useTheme } from '../../../src/hooks/useTheme';
import { useAlert } from '../../../src/context/AlertContext';
import { useToast } from '../../../src/context/ToastContext';
import { ModalWrapper } from '../../../src/components/ui/ModalWrapper';
import { GlassCard } from '../../../src/components/ui/GlassCard';
import { ASTRA_APP } from '../../../src/theme/astraAppTokens';

const getMediaUrl = (url: string) => {
  if (!url) return '';
  let resolved = url;
  if (!resolved.startsWith('http')) {
    resolved = `${SOCKET_SERVER_URL}${resolved.startsWith('/') ? '' : '/'}${resolved}`;
  }
  // On real physical Android devices, replace emulator 10.0.2.2/localhost with active server host
  if (Platform.OS === 'android' && (resolved.includes('10.0.2.2') || resolved.includes('localhost'))) {
    const serverUrl = SOCKET_SERVER_URL.replace(/\/$/, '');
    if (serverUrl && !serverUrl.includes('10.0.2.2') && !serverUrl.includes('localhost')) {
      resolved = resolved.replace(/http:\/\/(10\.0\.2\.2|localhost):4000/, serverUrl);
    }
  }
  return resolved;
};

export default function ProfileScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const dispatch = useDispatch();
  const authUser = useSelector((state: RootState) => state.auth.user);
  const { isDark, colors } = useTheme();
  const { showAlert, showConfirm } = useAlert();
  const { showSuccess, showError } = useToast();
  
  const isOwn = !id || id === 'me' || id === authUser?._id || id === authUser?.handle;

  const handleBack = () => {
    try {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/(tabs)/chats' as any);
      }
    } catch {
      router.replace('/(tabs)/chats' as any);
    }
    return true;
  };

  useEffect(() => {
    const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleBack();
      return true;
    });
    return () => backSub.remove();
  }, []);

  const [profile, setProfile] = useState<any>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [friends, setFriends] = useState<any[]>([]);
  const [rooms, setRooms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  
  const [relationship, setRelationship] = useState<any>(null);
  const [isFriend, setIsFriend] = useState(false);
  const [hasPendingRequest, setHasPendingRequest] = useState(false);
  const [friendRequestSent, setFriendRequestSent] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  
  const [activeTab, setActiveTab] = useState('posts'); // posts, connections, activity
  
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [selectedPostForOptions, setSelectedPostForOptions] = useState<any>(null);
  const [commentsVisible, setCommentsVisible] = useState(false);
  const [lightboxMedia, setLightboxMedia] = useState<LightboxMediaItem | null>(null);

  // Create post state
  const [newPostText, setNewPostText] = useState('');
  const [newPostMediaUri, setNewPostMediaUri] = useState<string | null>(null);
  const [newPostMediaType, setNewPostMediaType] = useState<'image' | 'video'>('image');
  const [isSubmittingPost, setIsSubmittingPost] = useState(false);

  // Archived posts state
  const [archivedPosts, setArchivedPosts] = useState<any[]>([]);
  const [archivedLoading, setArchivedLoading] = useState(false);

  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editHandle, setEditHandle] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editAvatarUrl, setEditAvatarUrl] = useState('');
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [avatarGender, setAvatarGender] = useState<'men' | 'women'>('men');
  const [avatarViewModalVisible, setAvatarViewModalVisible] = useState(false);
  
  const predefinedAvatars = {
    men: ['man1.png', 'man2.png', 'man3.png', 'man4.png', 'man6.jpg'],
    women: ['woman1.png', 'woman2.png', 'woman3.png', 'woman4.png', 'woman5.png', 'woman6.png', 'woman7.jpg', 'woman8.jpg', 'woman9.jpg', 'woman10.jpg', 'woman11.jpg']
  };

  useEffect(() => {
    loadProfile();
  }, [id]);

  const loadProfile = async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true);
      const targetHandle = (id === 'me' ? authUser?.handle : id) || authUser?.handle;
      
      const [profileRes, postsRes, friendsRes, roomsRes] = await Promise.allSettled([
        axiosClient.get(ENDPOINTS.USERS.PROFILE(targetHandle as string)),
        axiosClient.get(`/posts/${targetHandle}`),
        axiosClient.get(ENDPOINTS.FRIENDS.ALL),
        axiosClient.get(`/users/${targetHandle}/rooms`)
      ]);

      let fetchedProfile: any = null;
      if (profileRes.status === 'fulfilled' && profileRes.value.data.success) {
        fetchedProfile = profileRes.value.data.data?.user || profileRes.value.data.user;
        setProfile(fetchedProfile);
      }
      
      if (postsRes.status === 'fulfilled' && postsRes.value.data.success) {
        setPosts(postsRes.value.data.data?.posts || postsRes.value.data.posts || []);
      }
      
      let loadedFriends: any[] = [];
      if (friendsRes.status === 'fulfilled' && friendsRes.value.data.success) {
        loadedFriends = friendsRes.value.data.data?.friends || friendsRes.value.data.friends || [];
      }

      if (roomsRes.status === 'fulfilled') {
        const data = roomsRes.value.data;
        setRooms(data.data?.rooms || data.rooms || data || []);
      }
      
      if (id === 'me' || id === authUser?._id || id === authUser?.handle || !id) {
        setFriends(loadedFriends);
      } else {
        setFriends([]);
      }
      
      // Calculate Relationship status
      if (!isOwn && fetchedProfile) {
        setIsBlocked(authUser?.blockedUsers?.includes(fetchedProfile._id) || false);
        const isCurrentFriend = loadedFriends.some(f => 
          f._id === fetchedProfile._id || f.handle === fetchedProfile.handle
        );
        setIsFriend(isCurrentFriend);
        setHasPendingRequest(false);
        setFriendRequestSent(false);
        setRelationship({ isFollowing: false });
      }
    } catch (error) {
      console.error('Failed to load profile:', error);
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const initials = (name: string) => name ? name.substring(0, 2).toUpperCase() : 'U';

  const handleUnfriend = () => {
    showConfirm({
      title: 'Unfriend User',
      message: 'Are you sure you want to remove this friend?',
      confirmText: 'Unfriend',
      isDestructive: true,
      onConfirm: async () => {
        try {
          setIsFriend(false); // Optimistic UI
          const res = await axiosClient.post(ENDPOINTS.FRIENDS.REMOVE, { friendHandle: profile?.handle || id });
          if (!res.data.success) {
            loadProfile(false);
          } else {
            showSuccess('Unfriended', 'User has been removed from your friends list.');
          }
        } catch (e) {
          loadProfile(false);
          showError('Error', 'Failed to remove friend.');
        }
      },
    });
  };

  const handleAddFriend = async () => {
    try {
      setFriendRequestSent(true);
      const targetHandle = profile?.handle || (id && typeof id === 'string' && id !== 'me' ? id : '');
      const res = await axiosClient.post(ENDPOINTS.FRIENDS.REQUEST, { to: targetHandle });
      if (!res.data.success) {
        setFriendRequestSent(false);
        showError('Error', 'Failed to send request.');
      } else {
        showSuccess('Request Sent', 'Friend request sent successfully.');
      }
    } catch (e) {
      setFriendRequestSent(false);
      showError('Error', 'An error occurred while sending friend request.');
    }
  };

  const handleMessage = async () => {
    try {
      const targetUserId = profileData?._id || profileData?.id;
      const targetName = profileData?.name || profileData?.displayName || profileData?.username || (profileData?.handle ? `@${profileData.handle.replace(/^@+/, '')}` : 'User');
      const targetAvatar = profileData?.avatar?.url || profileData?.avatar || '';
      const targetHandle = profileData?.handle;
      const res = await axiosClient.post(ENDPOINTS.CHAT.INDIVIDUAL, { 
        userId: targetUserId,
        participantHandle: targetHandle 
      });
      const chatId = res.data?.data?.chat?._id || res.data?.data?.chat?.id || res.data?.chatId || res.data?.data?._id || res.data?._id;
      if (chatId && /^[0-9a-fA-F]{24}$/.test(chatId)) {
        router.push({
          pathname: `/(tabs)/chats/${chatId}`,
          params: {
            recipientId: targetUserId,
            recipientName: targetName,
            recipientAvatar: targetAvatar,
            handle: targetHandle
          }
        } as any);
      } else {
        showError('Could not open chat conversation');
      }
    } catch (e: any) {
      console.error('[Profile] handleMessage error:', e?.response?.data || e.message);
      showError(e?.response?.data?.message || 'Could not open chat conversation');
    }
  };

  const handleEditProfile = async () => {
    try {
      setLoading(true);
      // Send location as backend-safe object (never a raw string)
      const trimmedLocation = editLocation.trim();
      let formattedLocation: { city: string; country?: string } | undefined = undefined;
      if (trimmedLocation) {
        const parts = trimmedLocation.split(',').map((p) => p.trim()).filter(Boolean);
        formattedLocation = parts.length > 1
          ? { city: parts[0], country: parts.slice(1).join(', ') }
          : { city: trimmedLocation };
      }
      const payload: any = { 
        name: editName, 
        bio: editBio,
        ...(formattedLocation ? { location: formattedLocation } : { location: { city: '' } }),
        avatar: editAvatarUrl || profile?.avatar?.url || profile?.avatar
      };
      
      // The prompt mentioned ENDPOINTS.USERS.PROFILE but that takes a handle. 
      // ENDPOINTS.USERS.PROFILE_UPDATE is exactly '/users/profile'.
      const res = await axiosClient.patch(ENDPOINTS.USERS.PROFILE_UPDATE || '/users/profile', payload);
      
      const updatedUser = res.data?.data?.user || res.data?.user || { ...authUser, ...payload };
      dispatch(updateUser(updatedUser));
      
      setEditModalVisible(false);
      loadProfile(true); // reload to get new changes
      showSuccess('Profile updated successfully!');
    } catch (err) {
      setLoading(false);
      console.log('Update error:', err);
      showError('Failed to update profile.');
    }
  };

  const handleAttachAvatar = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      
      if (!result.canceled && result.assets && result.assets.length > 0) {
        setIsUploadingAvatar(true);
        const uri = result.assets[0].uri;
        const response = await uploadMedia(uri);
        const fileUrl = response?.data?.url || response?.fileUrl || response?.url || response?.filePath || (typeof response === 'string' ? response : ''); 
        setEditAvatarUrl(fileUrl);
      }
    } catch (error) {
      showError('There was an error uploading your image.');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const openEditModal = () => {
    setEditName(profileData?.name || '');
    setEditBio(profileData?.bio || '');
    setEditHandle(profileData?.handle || '');
    // Safely hydrate editLocation from object or string
    const loc = profileData?.location;
    const hydratedLocation = typeof loc === 'string'
      ? loc
      : loc?.city
      ? (loc?.country ? `${loc.city}, ${loc.country}` : loc.city)
      : '';
    setEditLocation(hydratedLocation);
    setEditAvatarUrl(profileData?.avatar?.url || profileData?.avatar || '');
    setEditModalVisible(true);
  };

  const handleBlock = () => {
    showConfirm({
      title: 'Block User',
      message: 'Are you sure you want to block this user? They will no longer be able to message you or view your profile.',
      confirmText: 'Block',
      isDestructive: true,
      onConfirm: async () => {
        try {
          const userId = profileData?._id || profileData?.id;
          if (userId) {
            setIsBlocked(true);
            await axiosClient.post(ENDPOINTS.USERS.BLOCK(userId));
            
            // Update Redux authUser state
            const currentBlocked = authUser?.blockedUsers || [];
            if (!currentBlocked.includes(userId)) {
              dispatch(updateUser({ blockedUsers: [...currentBlocked, userId] }));
            }
          }
        } catch (e) {
          setIsBlocked(false);
          console.log(e);
        }
      },
    });
  };

  const handleUnblock = () => {
    showConfirm({
      title: 'Unblock User',
      message: 'Are you sure you want to unblock this user?',
      confirmText: 'Unblock',
      onConfirm: async () => {
        try {
          const userId = profileData?._id || profileData?.id;
          if (userId) {
            setIsBlocked(false);
            await axiosClient.delete(ENDPOINTS.USERS.UNBLOCK(userId));
            
            // Update Redux authUser state
            const currentBlocked = authUser?.blockedUsers || [];
            dispatch(updateUser({ blockedUsers: currentBlocked.filter(id => id !== userId) }));
          }
        } catch (e) {
          setIsBlocked(true);
          console.log(e);
        }
      },
    });
  };

  const handleLikePost = async (postId: string) => {
    // Optimistic UI Update
    const newPosts = posts.map((p: any) => {
      if (p._id === postId || p.id === postId) {
        const likesArr = Array.isArray(p.likes) ? p.likes : [];
        const isLiked = likesArr.some((id: any) => id === authUser?._id || id?._id === authUser?._id || String(id) === String(authUser?._id));
        const newLikes = isLiked 
          ? likesArr.filter((id: any) => id !== authUser?._id && id?._id !== authUser?._id && String(id) !== String(authUser?._id))
          : [...likesArr, authUser?._id];
        return { ...p, likes: newLikes, isLiked: !isLiked };
      }
      return p;
    });
    setPosts(newPosts);
    
    try {
      await axiosClient.post(ENDPOINTS.POSTS.LIKE(postId));
      loadProfile(false); // Silently re-sync with server
    } catch (e) {
      console.log(e);
      loadProfile(false); // Revert if failed
    }
  };

  const handleShare = (post: any) => {
    Share.share({
      message: `Check out this post by ${post.author?.name || 'someone'}:\n\n${post.content}`,
    });
  };

  const openComments = (postId: string) => {
    setSelectedPostId(postId);
    setCommentsVisible(true);
  };

  const handlePickMediaForProfilePost = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.All,
        allowsEditing: true,
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setNewPostMediaUri(asset.uri);
        setNewPostMediaType(asset.type === 'video' || asset.uri.match(/\.(mp4|mov|webm)$/i) ? 'video' : 'image');
      }
    } catch (err: any) {
      showError('Failed to pick media.');
    }
  };

  const handleCreateProfilePost = async () => {
    if (!newPostText.trim() && !newPostMediaUri) {
      showError('Please write some content or attach a photo/video.');
      return;
    }

    setIsSubmittingPost(true);
    try {
      let uploadedMediaUrl: string | null = null;
      if (newPostMediaUri) {
        const uploadRes = await uploadMedia(newPostMediaUri);
        uploadedMediaUrl = uploadRes?.data?.url || uploadRes?.fileUrl || uploadRes?.url || (typeof uploadRes === 'string' ? uploadRes : null);
      }

      const payload = {
        content: newPostText.trim(),
        mediaUrl: uploadedMediaUrl,
        mediaType: newPostMediaUri ? newPostMediaType : undefined,
      };

      const res = await axiosClient.post(ENDPOINTS.POSTS.CREATE, payload);
      const createdPost = res.data?.data?.post || res.data?.post || res.data?.data;
      if (createdPost) {
        setPosts(prev => [createdPost, ...prev]);
      }
      setNewPostText('');
      setNewPostMediaUri(null);
      showSuccess('Post created successfully!');
    } catch (err: any) {
      console.error('Failed to create post:', err);
      showError(err.response?.data?.message || err.message || 'Failed to create post.');
    } finally {
      setIsSubmittingPost(false);
    }
  };

  const loadArchivedPosts = async () => {
    if (!isOwn) return;
    setArchivedLoading(true);
    try {
      const res = await axiosClient.get(ENDPOINTS.POSTS.ARCHIVED);
      if (res.data?.success) {
        setArchivedPosts(res.data?.data?.posts || res.data?.posts || []);
      }
    } catch (e: any) {
      console.warn('Failed to load archived posts:', e.message);
    } finally {
      setArchivedLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'archived') {
      loadArchivedPosts();
    }
  }, [activeTab]);

  const handlePostArchived = (postId: string) => {
    setPosts(prev => prev.filter(p => (p._id || p.id) !== postId));
    loadArchivedPosts();
  };

  const handlePostUnarchived = (postId: string) => {
    setArchivedPosts(prev => prev.filter(p => (p._id || p.id) !== postId));
    loadProfile(false);
  };

  const handlePostDeleted = (postId: string) => {
    setPosts(prev => prev.filter(p => (p._id || p.id) !== postId));
    setArchivedPosts(prev => prev.filter(p => (p._id || p.id) !== postId));
  };

  const profileData = isOwn ? { ...(authUser || {}), ...(profile || {}) } : (profile || {});
  
  const getAvatarUri = (avatarObj: any) => {
    return getMediaUrl(avatarObj);
  };

  if (loading) {
    return (
      <View style={[s.container, { backgroundColor: ASTRA_APP.canvas, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color="#3b82f6" />
      </View>
    );
  }

  return (
    <View style={[s.container, { backgroundColor: ASTRA_APP.canvas }]}>
      <StatusBar barStyle="light-content" />

      <ScrollView showsVerticalScrollIndicator={false}>
        
        {/* Header Group */}
        <View>
          {/* Cover Photo */}
          <View style={s.coverPhoto} />

          {/* Profile Info Section */}
          <View style={[s.profileHeader, { backgroundColor: ASTRA_APP.canvas }]}>
            <TouchableOpacity activeOpacity={0.8} onPress={() => setAvatarViewModalVisible(true)}>
              <View style={{ position: 'relative', width: 100, height: 100, marginTop: -50, marginBottom: 12 }}>
                <View style={[s.avatarWrap, { borderColor: ASTRA_APP.brand, overflow: 'hidden' }]}>
                  {profileData?.avatar ? (
                    <Image 
                      source={{ uri: getAvatarUri(profileData.avatar) }} 
                      style={{ width: '100%', height: '100%', borderRadius: 50 }}
                      resizeMode="cover"
                    />
                  ) : (
                    <Text style={s.avatarText}>{initials(profileData?.name)}</Text>
                  )}
                </View>
                {profileData?.isOnline && <View style={s.onlineBadge} />}
              </View>
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[s.userName, { color: ASTRA_APP.textPrimary }]}>{profileData?.name || profileData?.displayName || profileData?.username || (profileData?.handle ? `@${profileData.handle.replace(/^@+/, '')}` : 'User')}</Text>
              <SynergyBadge score={profileData?.synergyScore || 150} />
            </View>
            <Text style={[s.userHandle, { color: ASTRA_APP.textMuted }]}>@{profileData?.handle || profileData?.username || 'user'}</Text>
            <Text style={[s.userBio, { color: ASTRA_APP.textSecondary }]}>{profileData?.bio || 'No bio yet.'}</Text>

            {/* Stats */}
            <View style={[s.statsRow, { backgroundColor: ASTRA_APP.surfaceSolid, borderColor: ASTRA_APP.border }]}>
              <TouchableOpacity style={s.statItem} onPress={() => setActiveTab('posts')} activeOpacity={0.7}>
                <Text style={[s.statValue, { color: ASTRA_APP.textPrimary }]}>{posts.length}</Text>
                <Text style={[s.statLabel, { color: ASTRA_APP.textMuted }]}>Posts</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.statItem} onPress={() => setActiveTab('connections')} activeOpacity={0.7}>
                <Text style={[s.statValue, { color: ASTRA_APP.textPrimary }]}>{profileData?.stats?.friendsCount || profileData?.friends?.length || 0}</Text>
                <Text style={[s.statLabel, { color: ASTRA_APP.textMuted }]}>Friends</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.statItem} onPress={() => setActiveTab('connections')} activeOpacity={0.7}>
                <Text style={[s.statValue, { color: ASTRA_APP.textPrimary }]}>{profileData?.followersCount || profileData?.followers?.length || 0}</Text>
                <Text style={[s.statLabel, { color: ASTRA_APP.textMuted }]}>Followers</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.statItem} onPress={() => setActiveTab('connections')} activeOpacity={0.7}>
                <Text style={[s.statValue, { color: ASTRA_APP.textPrimary }]}>{profileData?.followingCount || profileData?.following?.length || 0}</Text>
                <Text style={[s.statLabel, { color: ASTRA_APP.textMuted }]}>Following</Text>
              </TouchableOpacity>
            </View>

            {/* Action Buttons */}
            <View style={s.actionsRow}>
              {isOwn ? (
                <>
                  <TouchableOpacity style={[s.actionBtn, s.actionBtnPrimary]} onPress={openEditModal}>
                    <MaterialIcons name="edit" size={18} color="#fff" />
                    <Text style={s.actionBtnTextPrimary}>Edit Profile</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[s.actionBtnSecondary, { backgroundColor: ASTRA_APP.surfaceRaised }]} onPress={() => router.push('/settings' as any)}>
                    <MaterialIcons name="settings" size={18} color={ASTRA_APP.textSecondary} />
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  {isBlocked ? (
                    <TouchableOpacity style={[s.actionBtn, s.actionBtnOutline, { borderColor: '#ef4444' }]} onPress={handleUnblock}>
                      <MaterialIcons name="lock-open" size={18} color="#ef4444" />
                      <Text style={[s.actionBtnTextOutline, { color: '#ef4444' }]}>Unblock</Text>
                    </TouchableOpacity>
                  ) : (
                    <>
                      {isFriend ? (
                        <TouchableOpacity 
                          style={[s.actionBtn, s.actionBtnOutline, { borderColor: '#ef4444', backgroundColor: 'transparent' }]}
                          onPress={handleUnfriend}
                        >
                          <Feather name="user-x" size={18} color="#ef4444" />
                          <Text style={[s.actionBtnTextOutline, { color: '#ef4444' }]}>Unfriend</Text>
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity 
                          style={[s.actionBtn, friendRequestSent || hasPendingRequest ? s.actionBtnOutline : s.actionBtnPrimary]}
                          onPress={friendRequestSent || hasPendingRequest ? undefined : handleAddFriend}
                          disabled={friendRequestSent || hasPendingRequest}
                        >
                          <MaterialIcons name={friendRequestSent || hasPendingRequest ? "how-to-reg" : "person-add"} size={18} color={friendRequestSent || hasPendingRequest ? '#3b82f6' : '#fff'} />
                          <Text style={friendRequestSent || hasPendingRequest ? s.actionBtnTextOutline : s.actionBtnTextPrimary}>
                            {friendRequestSent || hasPendingRequest ? 'Request Sent' : 'Add Friend'}
                          </Text>
                        </TouchableOpacity>
                      )}
                      
                      <TouchableOpacity 
                        style={[s.actionBtn, isFriend ? s.actionBtnPrimary : s.actionBtnOutline]}
                        onPress={handleMessage}
                      >
                        <MaterialIcons name="chat" size={18} color={isFriend ? '#fff' : colors.textSecondary} />
                        <Text style={isFriend ? s.actionBtnTextPrimary : s.actionBtnTextOutline}>Message</Text>
                      </TouchableOpacity>

                      <TouchableOpacity 
                        style={[s.actionBtn, s.actionBtnOutline, { paddingHorizontal: 12 }]}
                        onPress={handleBlock}
                      >
                        <MaterialIcons name="block" size={18} color="#ef4444" />
                        <Text style={[s.actionBtnTextOutline, { color: '#ef4444' }]}>Block</Text>
                      </TouchableOpacity>
                    </>
                  )}
                </>
              )}
            </View>
          </View>
        </View>

        {isBlocked ? (
          <View style={s.blockedContainer}>
            <MaterialIcons name="block" size={48} color={colors.textMuted} />
            <Text style={[s.blockedTitle, { color: colors.textPrimary }]}>User Blocked</Text>
            <Text style={[s.blockedText, { color: colors.textSecondary }]}>You have blocked this user. You will not see their posts, activity, or connections.</Text>
          </View>
        ) : (
          <>
            {/* Create Post Card (Owner Only) */}
            {isOwn && (
              <View style={[s.createPostCard, { backgroundColor: ASTRA_APP.surfaceSolid, borderColor: ASTRA_APP.border }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={[s.smallAvatar, { overflow: 'hidden' }]}>
                    {profileData?.avatar ? (
                      <Image source={{ uri: getAvatarUri(profileData.avatar) }} style={{ width: '100%', height: '100%', borderRadius: 19 }} />
                    ) : (
                      <Text style={s.smallAvatarText}>{initials(profileData?.name)}</Text>
                    )}
                  </View>
                  <TextInput
                    style={[s.createPostInput, { color: ASTRA_APP.textPrimary, backgroundColor: ASTRA_APP.surfaceRaised, borderColor: ASTRA_APP.border }]}
                    placeholder="Share an update or photo..."
                    placeholderTextColor={ASTRA_APP.textMuted}
                    value={newPostText}
                    onChangeText={setNewPostText}
                    multiline
                  />
                </View>

                {newPostMediaUri && (
                  <View style={{ position: 'relative', marginTop: 10 }}>
                    <Image source={{ uri: newPostMediaUri }} style={{ width: '100%', height: 160, borderRadius: 10 }} />
                    <TouchableOpacity
                      style={s.removeMediaBtn}
                      onPress={() => setNewPostMediaUri(null)}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                      <MaterialIcons name="close" size={16} color="#fff" />
                    </TouchableOpacity>
                  </View>
                )}

                <View style={s.createPostActions}>
                  <TouchableOpacity style={s.attachMediaBtn} onPress={handlePickMediaForProfilePost} activeOpacity={0.7}>
                    <MaterialIcons name="image" size={20} color="#3b82f6" />
                    <Text style={{ color: '#3b82f6', fontSize: 13, fontWeight: '600' }}>Photo / Video</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[s.submitPostBtn, (!newPostText.trim() && !newPostMediaUri) && { opacity: 0.5 }]}
                    onPress={handleCreateProfilePost}
                    disabled={isSubmittingPost || (!newPostText.trim() && !newPostMediaUri)}
                    activeOpacity={0.8}
                  >
                    {isSubmittingPost ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={s.submitPostText}>Share Post</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Sticky Tabs (Index 1) */}
            <View style={[s.tabsContainer, { flexDirection: 'row', width: '100%', justifyContent: 'space-around', backgroundColor: ASTRA_APP.surface, borderBottomWidth: 1, borderBottomColor: ASTRA_APP.border }]}>
              {['posts', ...(isOwn ? ['archived'] : []), 'connections', 'activity'].map((tab) => (
                <TouchableOpacity 
                  key={tab} 
                  style={[s.tabItem, activeTab === tab && s.tabItemActive]}
                  onPress={() => setActiveTab(tab)}
                >
                  <Text style={[s.tabText, { color: ASTRA_APP.textMuted }, activeTab === tab && s.tabTextActive]}>
                    {tab.charAt(0).toUpperCase() + tab.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Tab Content */}
            <View style={s.tabContent}>
              {activeTab === 'posts' && (
                posts.length === 0 ? (
                  <View style={s.emptyState}>
                    <MaterialIcons name="post-add" size={48} color={ASTRA_APP.textMuted} />
                    <Text style={[s.emptyStateTitle, { color: ASTRA_APP.textPrimary }]}>No posts yet</Text>
                    <Text style={[s.emptyStateSub, { color: ASTRA_APP.textMuted }]}>{isOwn ? "Share your first post!" : "This user hasn't posted anything."}</Text>
                  </View>
                ) : (
                  posts.map((post, index) => (
                    <View key={`${post._id}-${index}`} style={[s.postCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder, borderWidth: 1 }]}>
                      <View style={[s.postHead, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
                        <View>
                          <Text style={[s.postAuthor, { color: colors.textPrimary }]}>{post.author?.name || profileData?.name}</Text>
                          <Text style={[s.postTime, { color: colors.textMuted }]}>{new Date(post.createdAt).toLocaleDateString()}</Text>
                        </View>
                        {isOwn && (
                          <TouchableOpacity
                            onPress={() => setSelectedPostForOptions(post)}
                            style={{ padding: 6 }}
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                          >
                            <MaterialIcons name="more-horiz" size={20} color={colors.textMuted} />
                          </TouchableOpacity>
                        )}
                      </View>
                      <Text style={[s.postBody, { color: colors.textSecondary }]}>{post.content}</Text>
                      
                      {(() => {
                        const mediaList = (post.media && post.media.length > 0)
                          ? post.media.map((m: any) => typeof m === 'string' ? { url: m, type: 'image' } : m)
                          : (post.attachments && post.attachments.length > 0)
                          ? post.attachments.map((m: any) => typeof m === 'string' ? { url: m, type: 'image' } : m)
                          : (post.images && post.images.length > 0)
                          ? post.images.map((m: any) => typeof m === 'string' ? { url: m, type: 'image' } : m)
                          : (post.mediaUrl ? [{ url: post.mediaUrl, type: post.mediaType || (post.mediaUrl.match(/\.(mp4|mov|webm|avi)$/i) ? 'video' : 'image') }]
                          : (post.image ? [{ url: post.image, type: 'image' }] : []));

                        if (mediaList.length === 0) return null;

                        return (
                          <View style={{ marginTop: 12, borderRadius: 12, overflow: 'hidden', gap: 8 }}>
                            {mediaList.map((item: any, i: number) => {
                              const rawUrl = item.url || item.filePath || (typeof item === 'string' ? item : '');
                              const mediaSrc = getMediaUrl(rawUrl);
                              const isVideo = item.type === 'video' || (typeof rawUrl === 'string' && rawUrl.match(/\.(mp4|mov|webm|avi|mkv)$/i));
                              if (isVideo) {
                                return (
                                  <FeedVideoPlayer
                                    key={i}
                                    uri={mediaSrc}
                                    isActive={false}
                                    onPress={() => setLightboxMedia({
                                      url: mediaSrc,
                                      type: 'video',
                                      authorName: post.author?.name || profileData?.name,
                                      caption: post.content
                                    })}
                                  />
                                );
                              } else {
                                return (
                                  <TouchableOpacity
                                    key={i}
                                    activeOpacity={0.9}
                                    onPress={() => setLightboxMedia({
                                      url: mediaSrc,
                                      type: 'image',
                                      authorName: post.author?.name || profileData?.name,
                                      caption: post.content
                                    })}
                                  >
                                    <Image
                                      source={{ uri: mediaSrc }}
                                      style={{ width: '100%', height: 240, backgroundColor: colors.subCardBg, borderRadius: 12, resizeMode: 'cover' as const }}
                                    />
                                  </TouchableOpacity>
                                );
                              }
                            })}
                          </View>
                        );
                      })()}
                      
                      {(isFriend || isOwn) && (
                        (() => {
                          const likesArr = Array.isArray(post.likes) ? post.likes : [];
                          const liked = post.isLiked || (likesArr.length > 0 && authUser?._id ? likesArr.some((id: any) => id === authUser._id || id?._id === authUser._id || String(id) === String(authUser._id)) : false);
                          const likesCount = typeof post.likesCount === 'number' ? post.likesCount : (typeof post.likeCount === 'number' ? post.likeCount : (likesArr.length || (typeof post.likes === 'number' ? post.likes : 0)));
                          const commentsCount = typeof post.commentsCount === 'number' ? post.commentsCount : (typeof post.commentCount === 'number' ? post.commentCount : (Array.isArray(post.comments) ? post.comments.length : (typeof post.comments === 'number' ? post.comments : 0)));

                          return (
                            <View style={[s.postActions, { borderTopColor: colors.rowBorder }]}>
                              <TouchableOpacity style={s.postActionBtn} onPress={() => handleLikePost(post._id || post.id)}>
                                <MaterialIcons 
                                  name={liked ? "favorite" : "favorite-border"} 
                                  size={20} 
                                  color={liked ? "#8b5cf6" : colors.textMuted} 
                                />
                                <Text style={[s.postActionText, { color: colors.textSecondary }]}>{likesCount} Likes</Text>
                              </TouchableOpacity>
                              <TouchableOpacity style={s.postActionBtn} onPress={() => openComments(post._id || post.id)}>
                                <MaterialIcons name="chat-bubble-outline" size={20} color={colors.textMuted} />
                                <Text style={[s.postActionText, { color: colors.textSecondary }]}>{commentsCount} Comments</Text>
                              </TouchableOpacity>
                              <TouchableOpacity style={s.postActionBtn} onPress={() => handleShare(post)}>
                                <MaterialIcons name="share" size={20} color={colors.textMuted} />
                                <Text style={[s.postActionText, { color: colors.textSecondary }]}>Share</Text>
                              </TouchableOpacity>
                            </View>
                          );
                        })()
                      )}
                    </View>
                  ))
                )
              )}

              {/* Archived Posts Tab (Owner Only) */}
              {activeTab === 'archived' && (
                archivedLoading ? (
                  <View style={{ padding: 40, alignItems: 'center' }}>
                    <ActivityIndicator size="small" color="#3b82f6" />
                  </View>
                ) : archivedPosts.length === 0 ? (
                  <View style={s.emptyState}>
                    <MaterialIcons name="archive" size={48} color={colors.textMuted} />
                    <Text style={[s.emptyStateTitle, { color: colors.textPrimary }]}>No archived posts</Text>
                    <Text style={[s.emptyStateSub, { color: colors.textMuted }]}>Posts you archive will be stored here privately.</Text>
                  </View>
                ) : (
                  archivedPosts.map((post, index) => (
                    <View key={`${post._id}-${index}`} style={[s.postCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder, borderWidth: 1 }]}>
                      <View style={[s.postHead, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
                        <View>
                          <Text style={[s.postAuthor, { color: colors.textPrimary }]}>{post.author?.name || profileData?.name}</Text>
                          <Text style={[s.postTime, { color: colors.textMuted }]}>{new Date(post.createdAt).toLocaleDateString()} (Archived)</Text>
                        </View>
                        <TouchableOpacity
                          onPress={() => setSelectedPostForOptions(post)}
                          style={{ padding: 6 }}
                          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        >
                          <MaterialIcons name="more-horiz" size={20} color={colors.textMuted} />
                        </TouchableOpacity>
                      </View>
                      <Text style={[s.postBody, { color: colors.textSecondary }]}>{post.content}</Text>
                      
                      {(() => {
                        const mediaList = (post.media && post.media.length > 0)
                          ? post.media.map((m: any) => typeof m === 'string' ? { url: m, type: 'image' } : m)
                          : (post.attachments && post.attachments.length > 0)
                          ? post.attachments.map((m: any) => typeof m === 'string' ? { url: m, type: 'image' } : m)
                          : (post.images && post.images.length > 0)
                          ? post.images.map((m: any) => typeof m === 'string' ? { url: m, type: 'image' } : m)
                          : (post.mediaUrl ? [{ url: post.mediaUrl, type: post.mediaType || (post.mediaUrl.match(/\.(mp4|mov|webm|avi)$/i) ? 'video' : 'image') }]
                          : (post.image ? [{ url: post.image, type: 'image' }] : []));

                        if (mediaList.length === 0) return null;

                        return (
                          <View style={{ marginTop: 12, borderRadius: 12, overflow: 'hidden', gap: 8 }}>
                            {mediaList.map((item: any, i: number) => {
                              const rawUrl = item.url || item.filePath || (typeof item === 'string' ? item : '');
                              const mediaSrc = getMediaUrl(rawUrl);
                              const isVideo = item.type === 'video' || (typeof rawUrl === 'string' && rawUrl.match(/\.(mp4|mov|webm|avi|mkv)$/i));
                              if (isVideo) {
                                return (
                                  <FeedVideoPlayer
                                    key={i}
                                    uri={mediaSrc}
                                    isActive={false}
                                    onPress={() => setLightboxMedia({
                                      url: mediaSrc,
                                      type: 'video',
                                      authorName: post.author?.name || profileData?.name,
                                      caption: post.content
                                    })}
                                  />
                                );
                              } else {
                                return (
                                  <TouchableOpacity
                                    key={i}
                                    activeOpacity={0.9}
                                    onPress={() => setLightboxMedia({
                                      url: mediaSrc,
                                      type: 'image',
                                      authorName: post.author?.name || profileData?.name,
                                      caption: post.content
                                    })}
                                  >
                                    <Image
                                      source={{ uri: mediaSrc }}
                                      style={{ width: '100%', height: 240, backgroundColor: colors.subCardBg, borderRadius: 12, resizeMode: 'cover' as const }}
                                    />
                                  </TouchableOpacity>
                                );
                              }
                            })}
                          </View>
                        );
                      })()}
                    </View>
                  ))
                )
              )}

              {activeTab === 'connections' && (
                <View>
                  {/* Manage Connections button navigating to /(tabs)/friends */}
                  {isOwn && (
                    <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 }}>
                      <TouchableOpacity
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                          backgroundColor: 'rgba(59,130,246,0.14)',
                          borderColor: 'rgba(59,130,246,0.35)',
                          borderWidth: 1,
                          borderRadius: 12,
                          paddingVertical: 10,
                          paddingHorizontal: 16,
                        }}
                        onPress={() => router.push('/(tabs)/friends' as any)}
                        activeOpacity={0.75}
                      >
                        <MaterialIcons name="people" size={18} color="#3b82f6" />
                        <Text style={{ color: '#3b82f6', fontWeight: '700', fontSize: 14 }}>
                          Manage Connections
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                  {friends.length === 0 ? (
                    <View style={s.emptyState}>
                      <MaterialIcons name="people-outline" size={48} color={colors.textMuted} />
                      <Text style={[s.emptyStateTitle, { color: colors.textPrimary }]}>No Connections</Text>
                      <Text style={[s.emptyStateSub, { color: colors.textMuted }]}>{isOwn ? "You haven't added any friends yet." : "This user has no connections."}</Text>
                    </View>
                  ) : (
                    <View style={{ padding: 16, gap: 12 }}>
                      {friends.map((friend, index) => (
                        <TouchableOpacity 
                          key={`${friend._id || friend.handle}-${index}`} 
                          style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.cardBg, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.cardBorder }} 
                          onPress={() => router.push(`/(tabs)/profile/${friend._id || friend.handle}` as any)}
                          activeOpacity={0.7}
                        >
                          <Image source={{ uri: getAvatarUri(friend.avatar) }} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.subCardBg }} />
                          <View style={{ marginLeft: 12, flex: 1 }}>
                            <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: 'bold' }}>{friend.name}</Text>
                            <Text style={{ color: colors.textMuted, fontSize: 14 }}>@{friend.handle}</Text>
                          </View>
                          <TouchableOpacity 
                            style={{ padding: 8, marginRight: 4, backgroundColor: 'rgba(59,130,246,0.15)', borderRadius: 20 }}
                            onPress={async (e) => {
                              e.stopPropagation();
                              try {
                                const targetUserId = friend._id || friend.id;
                                const targetName = friend.name || friend.displayName || friend.username || (friend.handle ? `@${friend.handle.replace(/^@+/, '')}` : 'User');
                                const targetAvatar = friend.avatar?.url || friend.avatar || '';
                                const res = await axiosClient.post(ENDPOINTS.CHAT.INDIVIDUAL, { 
                                  userId: targetUserId,
                                  participantHandle: friend.handle 
                                });
                                const chatId = res.data?.data?.chat?._id || res.data?.data?.chat?.id || res.data?.chatId || res.data?.data?._id || res.data?._id;
                                if (chatId && /^[0-9a-fA-F]{24}$/.test(chatId)) {
                                  router.push({
                                    pathname: `/(tabs)/chats/${chatId}`,
                                    params: {
                                      recipientId: targetUserId,
                                      recipientName: targetName,
                                      recipientAvatar: targetAvatar,
                                      handle: friend.handle
                                    }
                                  } as any);
                                } else {
                                  showError('Could not open chat conversation');
                                }
                              } catch (err: any) {
                                showError(err?.response?.data?.message || 'Could not open chat');
                              }
                            }}
                          >
                            <MaterialIcons name="chat" size={20} color="#3b82f6" />
                          </TouchableOpacity>
                          <MaterialIcons name="chevron-right" size={24} color={colors.textMuted} />
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>
              )}

              {activeTab === 'activity' && (
                <View style={{ padding: 16, gap: 16 }}>
                  {posts.slice(0, 3).map((post, idx) => (
                    <View key={`act-${post._id}-${idx}`} style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.cardBg, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: colors.cardBorder }}>
                        <MaterialIcons name="post-add" size={20} color="#3b82f6" />
                      </View>
                      <View style={{ marginLeft: 12, flex: 1 }}>
                        <Text style={{ color: colors.textPrimary, fontSize: 15 }}>
                          <Text style={{ fontWeight: 'bold' }}>{profileData?.name}</Text> created a new post
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: 2 }}>{new Date(post.createdAt).toLocaleDateString()}</Text>
                      </View>
                    </View>
                  ))}
                  {posts.length === 0 && (
                    <View style={s.emptyState}>
                      <MaterialIcons name="history" size={48} color={colors.textMuted} />
                      <Text style={[s.emptyStateTitle, { color: colors.textPrimary }]}>Recent Activity</Text>
                      <Text style={[s.emptyStateSub, { color: colors.textMuted }]}>No recent activity found.</Text>
                    </View>
                  )}
                </View>
              )}

              {activeTab === 'rooms' && (
                rooms.length === 0 ? (
                  <View style={s.emptyState}>
                    <MaterialIcons name="mic" size={48} color={colors.textMuted} />
                    <Text style={[s.emptyStateTitle, { color: colors.textPrimary }]}>No Voice Rooms</Text>
                    <Text style={[s.emptyStateSub, { color: colors.textMuted }]}>No recent room history.</Text>
                  </View>
                ) : (
                  <View style={{ padding: 16, gap: 12 }}>
                    {rooms.map((room, index) => (
                      <TouchableOpacity key={`${room._id || room.id}-${index}`} style={{ backgroundColor: colors.cardBg, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.cardBorder }} onPress={() => router.push(`/voice-room/${room._id}`)}>
                        <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: 'bold' }}>{room.name || 'Voice Room'}</Text>
                        <Text style={{ color: colors.textMuted, fontSize: 14 }}>{new Date(room.createdAt || Date.now()).toLocaleDateString()}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )
              )}
            </View>
          </>
        )}
      </ScrollView>

      {/* Floating Top Back Button (Always accessible, outside and on top of ScrollView) */}
      <View 
        style={{ 
          position: 'absolute', 
          top: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 10 : 44, 
          left: 16, 
          zIndex: 9999, 
          elevation: 20 
        }}
      >
        <TouchableOpacity 
          style={s.backBtn}
          onPress={handleBack}
          hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}
          activeOpacity={0.7}
        >
          <MaterialIcons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
      </View>

      <CommentsModal 
        visible={commentsVisible} 
        onClose={() => setCommentsVisible(false)} 
        postId={selectedPostId} 
        onCommentAdded={loadProfile}
      />

      {/* Edit Profile Modal */}
      <ModalWrapper 
        visible={editModalVisible} 
        onClose={() => setEditModalVisible(false)} 
        title="Edit Profile"
        position="bottom"
      >
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
          <View style={{ alignItems: 'center', marginVertical: 16 }}>
            <View style={[s.avatarWrap, { marginTop: 0, width: 80, height: 80, borderRadius: 40, marginBottom: 0 }]}>
              {isUploadingAvatar ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : editAvatarUrl ? (
                <Image source={{ uri: getAvatarUri(editAvatarUrl) }} style={{ width: '100%', height: '100%', borderRadius: 40 }} />
              ) : (
                <Text style={s.avatarText}>{initials(editName)}</Text>
              )}
            </View>
            <TouchableOpacity style={{ marginTop: 12 }} onPress={handleAttachAvatar} disabled={isUploadingAvatar}>
              <Text style={{ color: '#3b82f6', fontWeight: 'bold' }}>Upload Custom Photo</Text>
            </TouchableOpacity>
          </View>

          <Text style={s.modalLabel}>Or choose an Avatar</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10, marginVertical: 10 }}>
            <TouchableOpacity onPress={() => setAvatarGender('men')} style={{ paddingHorizontal: 16, paddingVertical: 6, borderRadius: 20, backgroundColor: avatarGender === 'men' ? '#3b82f6' : '#334155' }}>
              <Text style={{ color: '#fff', fontWeight: 'bold' }}>Men</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setAvatarGender('women')} style={{ paddingHorizontal: 16, paddingVertical: 6, borderRadius: 20, backgroundColor: avatarGender === 'women' ? '#3b82f6' : '#334155' }}>
              <Text style={{ color: '#fff', fontWeight: 'bold' }}>Women</Text>
            </TouchableOpacity>
          </View>
          
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 10, gap: 12 }}>
            {predefinedAvatars[avatarGender].map((avatarFile) => (
              <TouchableOpacity 
                key={avatarFile}
                onPress={() => setEditAvatarUrl(`${SOCKET_SERVER_URL}/avatars/${avatarGender}/${avatarFile}`)}
                style={{ borderWidth: editAvatarUrl.includes(avatarFile) ? 3 : 0, borderColor: '#3b82f6', borderRadius: 30, padding: 2 }}
              >
                <Image source={{ uri: `${SOCKET_SERVER_URL}/avatars/${avatarGender}/${avatarFile}` }} style={{ width: 56, height: 56, borderRadius: 28 }} />
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={s.modalLabel}>Name</Text>
          <TextInput
            style={[s.modalInput, { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)', color: colors.textPrimary }]}
            value={editName}
            onChangeText={setEditName}
            placeholder="Your name"
            placeholderTextColor={colors.textMuted}
          />
          
          <Text style={s.modalLabel}>Handle (Cannot be changed here)</Text>
          <TextInput
            style={[s.modalInput, { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)', color: colors.textPrimary, opacity: 0.5 }]}
            value={editHandle}
            editable={false}
          />
          
          <Text style={s.modalLabel}>Location</Text>
          <TextInput
            style={[s.modalInput, { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)', color: colors.textPrimary }]}
            value={editLocation}
            onChangeText={setEditLocation}
            placeholder="City, Country"
            placeholderTextColor={colors.textMuted}
          />
          
          <Text style={s.modalLabel}>Bio</Text>
          <TextInput
            style={[s.modalInput, { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)', color: colors.textPrimary, height: 80 }]}
            value={editBio}
            onChangeText={setEditBio}
            placeholder="A short bio"
            placeholderTextColor={colors.textMuted}
            multiline
          />
          
          <View style={[s.modalButtons, { marginTop: 20 }]}>
            <TouchableOpacity style={s.modalBtnCancel} onPress={() => setEditModalVisible(false)}>
              <Text style={s.modalBtnCancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.modalBtnConfirm, { backgroundColor: '#3b82f6' }]} onPress={handleEditProfile}>
              <Text style={s.modalBtnConfirmText}>Save</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </ModalWrapper>

      {/* Avatar View Modal */}
      <Modal visible={avatarViewModalVisible} transparent animationType="fade" onRequestClose={() => setAvatarViewModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', alignItems: 'center' }}>
          <TouchableOpacity 
            style={{ position: 'absolute', top: 50, right: 20, zIndex: 10, padding: 10 }} 
            onPress={() => setAvatarViewModalVisible(false)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            activeOpacity={0.7}
          >
            <MaterialIcons name="close" size={32} color="#fff" />
          </TouchableOpacity>
          <View style={{ width: 300, height: 300, borderRadius: 150, overflow: 'hidden', borderWidth: 4, borderColor: '#3b82f6' }}>
            {profileData?.avatar ? (
              <Image 
                source={{ uri: getMediaUrl(profileData.avatar?.url || profileData.avatar || `https://api.dicebear.com/9.x/initials/png?seed=${encodeURIComponent(profileData?.name || profileData?.handle || 'User')}`) }} 
                style={{ width: '100%', height: '100%' }}
                resizeMode="cover"
              />
            ) : (
              <View style={{ flex: 1, backgroundColor: '#1e293b', justifyContent: 'center', alignItems: 'center' }}>
                <Text style={{ fontSize: 100, color: '#3b82f6', fontWeight: 'bold' }}>{initials(profileData?.name)}</Text>
              </View>
            )}
          </View>
          <Text style={{ marginTop: 24, fontSize: 24, color: '#fff', fontWeight: 'bold' }}>{profileData?.name}</Text>
          <Text style={{ marginTop: 8, fontSize: 16, color: '#94a3b8' }}>@{profileData?.handle}</Text>
        </View>
      </Modal>

      {/* Post Options Modal (Archive/Delete/Share) */}
      <PostOptionsModal
        visible={!!selectedPostForOptions}
        post={selectedPostForOptions}
        currentUserId={authUser?._id}
        onClose={() => setSelectedPostForOptions(null)}
        onPostArchived={handlePostArchived}
        onPostUnarchived={handlePostUnarchived}
        onPostDeleted={handlePostDeleted}
      />

      {/* Media Lightbox with Zoom */}
      <MediaLightboxModal
        visible={!!lightboxMedia}
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: ASTRA_APP.canvas },
  createPostCard: {
    borderRadius: 16,
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 16,
    borderWidth: 1,
  },
  createPostInput: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    minHeight: 44,
  },
  createPostActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  attachMediaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  submitPostBtn: {
    backgroundColor: ASTRA_APP.brand,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: ASTRA_APP.radiusSm + 2,
  },
  submitPostText: {
    color: ASTRA_APP.textOnBrand,
    fontWeight: 'bold',
    fontSize: 13,
  },
  removeMediaBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: ASTRA_APP.overlay,
    borderRadius: 12,
    padding: 4,
  },
  smallAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: ASTRA_APP.brand,
    justifyContent: 'center',
    alignItems: 'center',
  },
  smallAvatarText: {
    color: ASTRA_APP.textOnBrand,
    fontWeight: 'bold',
    fontSize: 14,
  },
  coverPhoto: {
    height: 160,
    backgroundColor: ASTRA_APP.surfaceRaised,
    borderBottomWidth: 1,
    borderBottomColor: ASTRA_APP.border,
  },
  backBtn: {
    margin: 0,
    width: 42, height: 42, borderRadius: 21,
    backgroundColor: ASTRA_APP.overlay,
    borderWidth: 1, borderColor: ASTRA_APP.borderStrong,
    justifyContent: 'center', alignItems: 'center'
  },
  profileHeader: {
    paddingHorizontal: 20, paddingBottom: 20,
    borderBottomWidth: 1, borderBottomColor: ASTRA_APP.borderSubtle,
  },
  avatarWrap: {
    width: 100, height: 100, borderRadius: 50,
    marginTop: 0, marginBottom: 0,
    borderWidth: 3, borderColor: ASTRA_APP.brand,
    backgroundColor: ASTRA_APP.surfaceRaised,
    justifyContent: 'center', alignItems: 'center'
  },
  avatarText: { color: ASTRA_APP.textPrimary, fontSize: 32, fontWeight: 'bold' },
  onlineBadge: {
    position: 'absolute', bottom: 4, right: 4,
    width: 20, height: 20, borderRadius: 10,
    backgroundColor: ASTRA_APP.emerald, borderWidth: 3, borderColor: ASTRA_APP.canvas
  },
  userName: { fontSize: 24, fontWeight: 'bold', color: ASTRA_APP.textPrimary },
  userHandle: { fontSize: 14, color: ASTRA_APP.textMuted, marginBottom: 12 },
  userBio: { fontSize: 14, color: ASTRA_APP.textSecondary, lineHeight: 20, marginBottom: 20 },
  
  statsRow: {
    flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center',
    backgroundColor: ASTRA_APP.surfaceSolid,
    borderWidth: 1, borderColor: ASTRA_APP.border,
    borderRadius: ASTRA_APP.radiusCard,
    paddingVertical: 14, paddingHorizontal: 12,
    marginBottom: 20,
  },
  statItem: { alignItems: 'center' },
  statValue: { fontSize: 18, fontWeight: 'bold', color: ASTRA_APP.textPrimary },
  statLabel: { fontSize: 12, color: ASTRA_APP.textMuted },

  actionsRow: { flexDirection: 'row', gap: 12 },
  actionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 11, borderRadius: ASTRA_APP.radiusCard
  },
  actionBtnPrimary: { backgroundColor: ASTRA_APP.brand },
  actionBtnTextPrimary: { color: ASTRA_APP.textOnBrand, fontWeight: 'bold', fontSize: 14 },
  actionBtnSecondary: {
    width: 44, borderRadius: ASTRA_APP.radiusCard, backgroundColor: ASTRA_APP.surfaceRaised,
    borderWidth: 1, borderColor: ASTRA_APP.border,
    justifyContent: 'center', alignItems: 'center'
  },
  actionBtnOutline: {
    backgroundColor: ASTRA_APP.surfaceSolid, borderWidth: 1, borderColor: ASTRA_APP.borderStrong
  },
  actionBtnTextOutline: { color: ASTRA_APP.textSecondary, fontWeight: 'bold', fontSize: 14 },

  tabsContainer: {
    flexDirection: 'row', backgroundColor: ASTRA_APP.surface, width: '100%', justifyContent: 'space-around',
    borderBottomWidth: 1, borderBottomColor: ASTRA_APP.border,
  },
  tabItem: {
    flex: 1, paddingVertical: 16, alignItems: 'center',
    borderBottomWidth: 2, borderBottomColor: 'transparent'
  },
  tabItemActive: { borderBottomColor: ASTRA_APP.brand },
  tabText: { color: ASTRA_APP.textMuted, fontSize: 14, fontWeight: '600' },
  tabTextActive: { color: ASTRA_APP.brandText },

  tabContent: { padding: 16, minHeight: 400 },
  emptyState: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 10 },
  emptyStateTitle: { color: ASTRA_APP.textPrimary, fontSize: 18, fontWeight: 'bold' },
  emptyStateSub: { color: ASTRA_APP.textMuted, fontSize: 14 },

  postCard: {
    backgroundColor: ASTRA_APP.surfaceSolid, borderRadius: ASTRA_APP.radiusCard, padding: 16, marginBottom: 16,
    borderWidth: 1, borderColor: ASTRA_APP.border,
  },
  avatar: {
    width: 100, height: 100, borderRadius: 50,
    backgroundColor: '#3b82f6', alignItems: 'center', justifyContent: 'center',
    borderWidth: 4, borderColor: '#090d16',
    alignSelf: 'center', marginTop: -50,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 10 },
  postHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  postAuthor: { color: '#fff', fontWeight: 'bold' },
  postTime: { color: '#64748b', fontSize: 12 },
  postBody: { color: '#cbd5e1', fontSize: 14, lineHeight: 22 },
  postActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#334155' },
  postActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  postActionText: { color: '#cbd5e1', fontSize: 13, fontWeight: '500', marginLeft: 6 },
  
  blockedContainer: { padding: 40, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  blockedTitle: { color: '#fff', fontSize: 20, fontWeight: 'bold', marginTop: 16, marginBottom: 8 },
  blockedText: { color: '#94a3b8', fontSize: 14, textAlign: 'center', lineHeight: 20 },

  // Custom Modal Styles
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center' },
  modalContainer: { width: '85%', backgroundColor: '#1e293b', borderRadius: 24, padding: 24, elevation: 5, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8 },
  modalHeader: { alignItems: 'center', marginBottom: 16 },
  modalIconBg: { width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center', marginBottom: 16 },
  modalTitle: { color: '#fff', fontSize: 20, fontWeight: 'bold', textAlign: 'center' },
  modalMessage: { color: '#94a3b8', fontSize: 15, textAlign: 'center', lineHeight: 22, marginBottom: 24 },
  modalButtons: { flexDirection: 'row', justifyContent: 'center', gap: 12 },
  modalBtnCancel: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: '#334155', alignItems: 'center' },
  modalBtnCancelText: { color: '#fff', fontSize: 15, fontWeight: 'bold' },
  modalBtnConfirm: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  modalBtnConfirmText: { color: '#fff', fontSize: 15, fontWeight: 'bold' },
  
  modalLabel: { color: '#94a3b8', fontSize: 13, marginBottom: 6, alignSelf: 'flex-start', marginTop: 12 },
  modalInput: { backgroundColor: '#0f172a', width: '100%', borderRadius: 12, padding: 14, color: '#fff', fontSize: 15, borderWidth: 1, borderColor: '#334155' }
});
