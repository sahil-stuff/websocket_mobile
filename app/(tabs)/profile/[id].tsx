import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Image, ActivityIndicator, Platform, Alert, SafeAreaView } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSelector } from 'react-redux';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';

export default function ProfileScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const authUser = useSelector((state: any) => state.auth.user);
  
  const isOwn = !id || id === authUser?._id || id === authUser?.handle;

  const [profile, setProfile] = useState<any>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [friends, setFriends] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  
  const [relationship, setRelationship] = useState<any>(null);
  const [isFriend, setIsFriend] = useState(false);
  const [hasPendingRequest, setHasPendingRequest] = useState(false);
  const [friendRequestSent, setFriendRequestSent] = useState(false);
  
  const [activeTab, setActiveTab] = useState('posts'); // posts, connections, activity

  useEffect(() => {
    loadProfile();
  }, [id]);

  const loadProfile = async () => {
    try {
      setLoading(true);
      const targetHandle = id || authUser?.handle;
      
      const [profileRes, postsRes, friendsRes] = await Promise.allSettled([
        axiosClient.get(ENDPOINTS.USERS.PROFILE(targetHandle as string)),
        axiosClient.get(`/posts/${targetHandle}`),
        axiosClient.get(ENDPOINTS.FRIENDS.ALL)
      ]);

      if (profileRes.status === 'fulfilled' && profileRes.value.data.success) {
        setProfile(profileRes.value.data.user);
      }
      
      if (postsRes.status === 'fulfilled' && postsRes.value.data.success) {
        setPosts(postsRes.value.data.posts || []);
      }
      
      if (friendsRes.status === 'fulfilled' && friendsRes.value.data.success) {
        setFriends(friendsRes.value.data.friends || []);
      }
      
      // Load Relationship status
      if (!isOwn) {
        // Just mock this for now to show UI elements since backend specifics for relationship status aren't perfectly mapped in endpoints
        setIsFriend(false);
        setHasPendingRequest(false);
        setFriendRequestSent(false);
        setRelationship({ isFollowing: false });
      }

    } catch (error) {
      console.error('Failed to load profile:', error);
    } finally {
      setLoading(false);
    }
  };

  const initials = (name: string) => name ? name.substring(0, 2).toUpperCase() : 'U';

  const profileData = isOwn ? authUser : (profile || {});

  if (loading) {
    return (
      <View style={[s.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color="#3b82f6" />
      </View>
    );
  }

  return (
    <View style={s.container}>
      <ScrollView showsVerticalScrollIndicator={false} stickyHeaderIndices={[2]}>
        
        {/* Cover Photo */}
        <View style={s.coverPhoto}>
          <SafeAreaView>
            <TouchableOpacity 
              style={s.backBtn}
              onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/friends' as any)}
            >
              <MaterialIcons name="arrow-back" size={24} color="#fff" />
            </TouchableOpacity>
          </SafeAreaView>
        </View>

        {/* Profile Info Section */}
        <View style={s.profileHeader}>
          <View style={s.avatarWrap}>
            <View style={s.avatar}>
              <Text style={s.avatarText}>{initials(profileData?.name || 'User')}</Text>
            </View>
            <View style={s.onlineBadge} />
          </View>

          <Text style={s.userName}>{profileData?.name || 'Unknown User'}</Text>
          <Text style={s.userHandle}>@{profileData?.handle || 'user'}</Text>
          <Text style={s.userBio}>{profileData?.bio || 'No bio yet.'}</Text>

          {/* Stats */}
          <View style={s.statsRow}>
            <View style={s.statItem}>
              <Text style={s.statValue}>{posts.length}</Text>
              <Text style={s.statLabel}>Posts</Text>
            </View>
            <View style={s.statItem}>
              <Text style={s.statValue}>{friends.length}</Text>
              <Text style={s.statLabel}>Friends</Text>
            </View>
            <View style={s.statItem}>
              <Text style={s.statValue}>{profileData?.followersCount || 0}</Text>
              <Text style={s.statLabel}>Followers</Text>
            </View>
          </View>

          {/* Action Buttons */}
          <View style={s.actionsRow}>
            {isOwn ? (
              <>
                <TouchableOpacity style={[s.actionBtn, s.actionBtnPrimary]}>
                  <MaterialIcons name="edit" size={18} color="#fff" />
                  <Text style={s.actionBtnTextPrimary}>Edit Profile</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.actionBtnSecondary}>
                  <MaterialIcons name="settings" size={18} color="#cbd5e1" />
                </TouchableOpacity>
              </>
            ) : (
              <>
                <TouchableOpacity 
                  style={[s.actionBtn, s.actionBtnPrimary]}
                  onPress={() => Alert.alert('Request Sent', 'Friend request has been sent!')}
                >
                  <MaterialIcons name="person-add" size={18} color="#fff" />
                  <Text style={s.actionBtnTextPrimary}>Add Friend</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[s.actionBtn, s.actionBtnOutline]}
                  onPress={() => Alert.alert('Coming Soon', 'Chat initiation coming soon')}
                >
                  <MaterialIcons name="chat" size={18} color="#cbd5e1" />
                  <Text style={s.actionBtnTextOutline}>Message</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>

        {/* Sticky Tabs */}
        <View style={s.tabsContainer}>
          {['posts', 'connections', 'activity'].map((tab) => (
            <TouchableOpacity 
              key={tab} 
              style={[s.tabItem, activeTab === tab && s.tabItemActive]}
              onPress={() => setActiveTab(tab)}
            >
              <Text style={[s.tabText, activeTab === tab && s.tabTextActive]}>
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
                <MaterialIcons name="post-add" size={48} color="#475569" />
                <Text style={s.emptyStateTitle}>No posts yet</Text>
                <Text style={s.emptyStateSub}>{isOwn ? "Share your first post!" : "This user hasn't posted anything."}</Text>
              </View>
            ) : (
              posts.map((post) => (
                <View key={post._id} style={s.postCard}>
                  <View style={s.postHead}>
                    <Text style={s.postAuthor}>{post.author?.name}</Text>
                    <Text style={s.postTime}>{new Date(post.createdAt).toLocaleDateString()}</Text>
                  </View>
                  <Text style={s.postBody}>{post.content}</Text>
                </View>
              ))
            )
          )}

          {activeTab === 'connections' && (
            <View style={s.emptyState}>
              <MaterialIcons name="people-outline" size={48} color="#475569" />
              <Text style={s.emptyStateTitle}>Connections</Text>
              <Text style={s.emptyStateSub}>{friends.length} Friends</Text>
            </View>
          )}

          {activeTab === 'activity' && (
            <View style={s.emptyState}>
              <MaterialIcons name="history" size={48} color="#475569" />
              <Text style={s.emptyStateTitle}>Recent Activity</Text>
              <Text style={s.emptyStateSub}>No recent activity found.</Text>
            </View>
          )}
        </View>

      </ScrollView>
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
    flexDirection: 'row', backgroundColor: '#0f172a',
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
  postHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  postAuthor: { color: '#fff', fontWeight: 'bold' },
  postTime: { color: '#64748b', fontSize: 12 },
  postBody: { color: '#cbd5e1', fontSize: 14, lineHeight: 22 }
});
