import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Platform, Alert, SafeAreaView, Modal, ScrollView, Share, TextInput, StatusBar } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../../src/store';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialIcons, Feather, Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS, SOCKET_SERVER_URL } from '../../../src/core/api/endpoints';
import { updateUser } from '../../../src/features/auth/authSlice';
import CommentsModal from '../../../src/components/post/CommentsModal';
import * as ImagePicker from 'expo-image-picker';
import { uploadMedia } from '../../../src/core/api/uploadMedia';
import SynergyBadge from '../../../src/components/SynergyBadge';
import { useTheme } from '../../../src/hooks/useTheme';
import { useAlert } from '../../../src/context/AlertContext';
import { useToast } from '../../../src/context/ToastContext';
import { ModalWrapper } from '../../../src/components/ui/ModalWrapper';
import { GlassCard } from '../../../src/components/ui/GlassCard';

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
  };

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
  const [commentsVisible, setCommentsVisible] = useState(false);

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
      const payload = { 
        name: editName, 
        bio: editBio,
        location: editLocation,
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
    setEditLocation(profileData?.location || '');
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

  const profileData = isOwn ? authUser : (profile || {});
  
  const getAvatarUri = (avatarObj: any) => {
    if (!avatarObj) return null;
    const uri = typeof avatarObj === 'string' ? avatarObj : avatarObj.url;
    if (!uri) return null;
    if (uri.startsWith('http')) return uri;
    return `${SOCKET_SERVER_URL}${uri.startsWith('/') ? '' : '/'}${uri}`;
  };

  if (loading) {
    return (
      <View style={[s.container, { backgroundColor: colors.bg, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color="#3b82f6" />
      </View>
    );
  }

  return (
    <View style={[s.container, { backgroundColor: colors.bg }]}>
      <StatusBar barStyle={colors.statusBar} />
      <ScrollView showsVerticalScrollIndicator={false}>
        
        {/* Header Group */}
        <View>
          {/* Cover Photo */}
          <View style={s.coverPhoto} />
          
          <SafeAreaView style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 }}>
            <TouchableOpacity 
              style={s.backBtn}
              onPress={handleBack}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              activeOpacity={0.7}
            >
                <MaterialIcons name="arrow-back" size={24} color="#fff" />
            </TouchableOpacity>
          </SafeAreaView>

          {/* Profile Info Section */}
          <View style={[s.profileHeader, { backgroundColor: colors.bg }]}>
            <TouchableOpacity activeOpacity={0.8} onPress={() => setAvatarViewModalVisible(true)}>
              <View style={[s.avatarWrap, { borderColor: colors.bg }]}>
                {profileData?.avatar ? (
                  <Image 
                    source={{ uri: getAvatarUri(profileData.avatar) }} 
                    style={{ width: '100%', height: '100%', borderRadius: 50 }}
                    contentFit="cover"
                    transition={200}
                  />
                ) : (
                  <Text style={s.avatarText}>{initials(profileData?.name)}</Text>
                )}
                {profileData?.isOnline && <View style={s.onlineBadge} />}
              </View>
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[s.userName, { color: colors.textPrimary }]}>{profileData?.name || 'Unknown User'}</Text>
              <SynergyBadge score={profileData?.synergyScore || 150} />
            </View>
            <Text style={[s.userHandle, { color: colors.textMuted }]}>@{profileData?.handle || 'unknown'}</Text>
            <Text style={[s.userBio, { color: colors.textSecondary }]}>{profileData?.bio || 'No bio yet.'}</Text>

            {/* Stats */}
            <View style={[s.statsRow, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
              <View style={s.statItem}>
                <Text style={[s.statValue, { color: colors.textPrimary }]}>{posts.length}</Text>
                <Text style={[s.statLabel, { color: colors.textMuted }]}>Posts</Text>
              </View>
              <View style={s.statItem}>
                <Text style={[s.statValue, { color: colors.textPrimary }]}>{profileData?.stats?.friendsCount || profileData?.friends?.length || 0}</Text>
                <Text style={[s.statLabel, { color: colors.textMuted }]}>Friends</Text>
              </View>
              <View style={s.statItem}>
                <Text style={[s.statValue, { color: colors.textPrimary }]}>{profileData?.followersCount || profileData?.followers?.length || 0}</Text>
                <Text style={[s.statLabel, { color: colors.textMuted }]}>Followers</Text>
              </View>
              <View style={s.statItem}>
                <Text style={[s.statValue, { color: colors.textPrimary }]}>{profileData?.followingCount || profileData?.following?.length || 0}</Text>
                <Text style={[s.statLabel, { color: colors.textMuted }]}>Following</Text>
              </View>
            </View>

            {/* Action Buttons */}
            <View style={s.actionsRow}>
              {isOwn ? (
                <>
                  <TouchableOpacity style={[s.actionBtn, s.actionBtnPrimary]} onPress={openEditModal}>
                    <MaterialIcons name="edit" size={18} color="#fff" />
                    <Text style={s.actionBtnTextPrimary}>Edit Profile</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[s.actionBtnSecondary, { backgroundColor: colors.iconBg }]} onPress={() => router.push('/settings' as any)}>
                    <MaterialIcons name="settings" size={18} color={colors.iconColor} />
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
            {/* Sticky Tabs (Index 1) */}
            <View style={[s.tabsContainer, { flexDirection: 'row', width: '100%', justifyContent: 'space-around', backgroundColor: colors.headerBg, borderBottomWidth: 1, borderBottomColor: colors.headerBorder }]}>
              {['posts', 'connections', 'activity', 'rooms'].map((tab) => (
                <TouchableOpacity 
                  key={tab} 
                  style={[s.tabItem, activeTab === tab && s.tabItemActive]}
                  onPress={() => setActiveTab(tab)}
                >
                  <Text style={[s.tabText, { color: colors.textMuted }, activeTab === tab && s.tabTextActive]}>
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
                    <MaterialIcons name="post-add" size={48} color={colors.textMuted} />
                    <Text style={[s.emptyStateTitle, { color: colors.textPrimary }]}>No posts yet</Text>
                    <Text style={[s.emptyStateSub, { color: colors.textMuted }]}>{isOwn ? "Share your first post!" : "This user hasn't posted anything."}</Text>
                  </View>
                ) : (
                  posts.map((post, index) => (
                    <View key={`${post._id}-${index}`} style={[s.postCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder, borderWidth: 1 }]}>
                      <View style={s.postHead}>
                        <Text style={[s.postAuthor, { color: colors.textPrimary }]}>{post.author?.name || profileData?.name}</Text>
                        <Text style={[s.postTime, { color: colors.textMuted }]}>{new Date(post.createdAt).toLocaleDateString()}</Text>
                      </View>
                      <Text style={[s.postBody, { color: colors.textSecondary }]}>{post.content}</Text>
                      
                      {post.media && post.media.length > 0 && (
                        <View style={{ marginTop: 12, borderRadius: 12, overflow: 'hidden' }}>
                          {post.media.map((item: any, i: number) => {
                            const mediaSrc = getMediaUrl(item.url);
                            if (item.type === 'video' || item.url?.endsWith('.mp4') || item.url?.endsWith('.mov')) {
                              return (
                                <WebView
                                  key={i}
                                  source={{ 
                                    html: `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0"><style>html,body{margin:0;padding:0;background:#000;width:100%;height:100%;display:flex;justify-content:center;align-items:center;}video{width:100%;height:100%;object-fit:contain;}</style></head><body><video src="${mediaSrc}" controls autoplay playsinline preload="auto" webkit-playsinline></video></body></html>` 
                                  }}
                                  style={{ width: '100%', aspectRatio: 16/9, backgroundColor: '#000' }}
                                  allowsInlineMediaPlayback={true}
                                  mediaPlaybackRequiresUserAction={false}
                                  mixedContentMode="always"
                                  originWhitelist={['*']}
                                  javaScriptEnabled={true}
                                  domStorageEnabled={true}
                                  allowFileAccess={true}
                                  allowsProtectedMedia={true}
                                  scalesPageToFit={true}
                                  scrollEnabled={false}
                                />
                              );
                            } else {
                              return (
                                <Image
                                  key={i}
                                  source={{ uri: mediaSrc }}
                                  style={{ width: '100%', aspectRatio: 4/3, backgroundColor: colors.subCardBg }}
                                  contentFit="cover"
                                />
                              );
                            }
                          })}
                        </View>
                      )}
                      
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

              {activeTab === 'connections' && (
                friends.length === 0 ? (
                  <View style={s.emptyState}>
                    <MaterialIcons name="people-outline" size={48} color={colors.textMuted} />
                    <Text style={[s.emptyStateTitle, { color: colors.textPrimary }]}>No Connections</Text>
                    <Text style={[s.emptyStateSub, { color: colors.textMuted }]}>{isOwn ? "You haven't added any friends yet." : "This user has no connections."}</Text>
                  </View>
                ) : (
                  <View style={{ padding: 16, gap: 12 }}>
                    {friends.map((friend, index) => (
                      <TouchableOpacity key={`${friend._id || friend.handle}-${index}`} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.cardBg, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.cardBorder }} onPress={() => router.push(`/(tabs)/profile/${friend._id}`)}>
                        <Image source={{ uri: getAvatarUri(friend.avatar) }} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.subCardBg }} />
                        <View style={{ marginLeft: 12, flex: 1 }}>
                          <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: 'bold' }}>{friend.name}</Text>
                          <Text style={{ color: colors.textMuted, fontSize: 14 }}>@{friend.handle}</Text>
                        </View>
                        <MaterialIcons name="chevron-right" size={24} color={colors.textMuted} />
                      </TouchableOpacity>
                    ))}
                  </View>
                )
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
                source={{ uri: getMediaUrl(profileData.avatar?.url || profileData.avatar || 'https://via.placeholder.com/150') }} 
                style={{ width: '100%', height: '100%' }}
                contentFit="cover"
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
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#090d16' },
  coverPhoto: {
    height: 160,
    backgroundColor: '#3b82f6', // Fallback color
    // If you had a real URL: backgroundImage...
  },
  backBtn: {
    margin: 16,
    width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center', alignItems: 'center'
  },
  profileHeader: {
    paddingHorizontal: 20, paddingBottom: 20,
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  avatarWrap: {
    width: 100, height: 100, borderRadius: 50,
    marginTop: -50, marginBottom: 12,
    borderWidth: 4, borderColor: '#090d16',
    backgroundColor: '#1d4ed8',
    justifyContent: 'center', alignItems: 'center'
  },
  avatarText: { color: '#fff', fontSize: 32, fontWeight: 'bold' },
  onlineBadge: {
    position: 'absolute', bottom: 4, right: 4,
    width: 20, height: 20, borderRadius: 10,
    backgroundColor: '#22c55e', borderWidth: 3, borderColor: '#090d16'
  },
  userName: { fontSize: 24, fontWeight: 'bold', color: '#fff' },
  userHandle: { fontSize: 14, color: '#64748b', marginBottom: 12 },
  userBio: { fontSize: 14, color: '#cbd5e1', lineHeight: 20, marginBottom: 20 },
  
  statsRow: { flexDirection: 'row', gap: 24, marginBottom: 20 },
  statItem: { alignItems: 'center' },
  statValue: { fontSize: 18, fontWeight: 'bold', color: '#fff' },
  statLabel: { fontSize: 12, color: '#64748b' },

  actionsRow: { flexDirection: 'row', gap: 12 },
  actionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 10, borderRadius: 12
  },
  actionBtnPrimary: { backgroundColor: '#0d59f2' },
  actionBtnTextPrimary: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  actionBtnSecondary: {
    width: 44, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.1)',
    justifyContent: 'center', alignItems: 'center'
  },
  actionBtnOutline: {
    backgroundColor: 'transparent', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)'
  },
  actionBtnTextOutline: { color: '#cbd5e1', fontWeight: 'bold', fontSize: 14 },

  tabsContainer: {
    flexDirection: 'row', backgroundColor: '#0f172a', width: '100%', justifyContent: 'space-around',
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  tabItem: {
    flex: 1, paddingVertical: 16, alignItems: 'center',
    borderBottomWidth: 2, borderBottomColor: 'transparent'
  },
  tabItemActive: { borderBottomColor: '#3b82f6' },
  tabText: { color: '#64748b', fontSize: 14, fontWeight: '600' },
  tabTextActive: { color: '#3b82f6' },

  tabContent: { padding: 16, minHeight: 400 },
  emptyState: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 10 },
  emptyStateTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  emptyStateSub: { color: '#64748b', fontSize: 14 },

  postCard: {
    backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 16, padding: 16, marginBottom: 16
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
