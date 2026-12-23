import React, { useState, useEffect } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, Image, Alert,
  StyleSheet, ActivityIndicator, SafeAreaView, Dimensions, Platform
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../../../src/store';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';
import { useToast } from '../../../src/context/ToastContext';
import { useUserProfileNavigation } from '../../../src/hooks/useUserProfileNavigation';

const TABS = ['Channels', 'Members', 'About'];
const { width } = Dimensions.get('window');

export default function CommunityDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const currentUser = useSelector((state: RootState) => state.auth.user);
  const { showInfo } = useToast();
  const { navigateToProfile } = useUserProfileNavigation();
  const [activeTab, setActiveTab] = useState('Channels');
  const [community, setCommunity] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (id && id !== 'undefined') {
      fetchCommunityData();
    } else {
      setLoading(false);
      console.warn("Invalid community ID provided:", id);
    }
  }, [id]);

  const fetchCommunityData = async () => {
    try {
      setLoading(true);
      const res = await axiosClient.get(ENDPOINTS.COMMUNITIES.DETAIL(id as string));
      setCommunity(res.data.data?.community || res.data.community || res.data.data || res.data);
    } catch (err) {
      console.error('Error fetching community detail:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAction = async (action: 'join' | 'leave') => {
    try {
      if (action === 'join') await axiosClient.post(ENDPOINTS.COMMUNITIES.JOIN(id as string));
      else await axiosClient.post(ENDPOINTS.COMMUNITIES.LEAVE(id as string));
      fetchCommunityData(); // Refresh to get updated member status
    } catch (err) {
      console.error(`Error trying to ${action} community:`, err);
    }
  };

  if (loading) {
    return (
      <View style={[s.root, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color="#3b82f6" />
      </View>
    );
  }

  if (!community) {
    return (
      <View style={[s.root, { justifyContent: 'center', alignItems: 'center' }]}>
        <Text style={{ color: '#ef4444' }}>Community not found.</Text>
        <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 20, padding: 10 }}>
          <Text style={{ color: '#60a5fa' }}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const currentUserId = currentUser?._id || currentUser?.id;
  const ownerId = typeof community.owner === 'object' ? (community.owner?._id || community.owner?.id) : community.owner;
  const isOwnerById = Boolean(currentUserId && ownerId && String(ownerId) === String(currentUserId));
  const isMemberInList = Boolean(
    currentUserId &&
    Array.isArray(community.members) &&
    community.members.some((m: any) => {
      const mId = m?.user?._id || m?.user?.id || (typeof m?.user === 'string' ? m.user : null) || m?._id || m?.id || (typeof m === 'string' ? m : null);
      return mId && String(mId) === String(currentUserId);
    })
  );
  const isMember = Boolean(community.isMember || community.joined || community.isOwner || isOwnerById || isMemberInList);

  return (
    <View style={s.root}>
      {/* Header Cover & Info */}
      <View style={s.coverImageWrap}>
        <View style={s.coverOverlay} />
        <SafeAreaView style={s.headerNav}>
          <TouchableOpacity onPress={() => router.back()} style={s.iconBtn}>
            <MaterialIcons name="arrow-back" size={24} color="#ffffff" />
          </TouchableOpacity>
          {isMember ? (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <View style={s.joinedBadgeSmall}>
                <Text style={s.joinedBadgeSmallText}>Joined</Text>
              </View>
              <TouchableOpacity style={s.iconBtn}>
                <MaterialIcons name="settings" size={20} color="#ffffff" />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => handleAction('leave')} style={s.iconBtn}>
                <MaterialIcons name="logout" size={20} color="#ef4444" />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity onPress={() => handleAction('join')} style={s.joinBtnSmall}>
              <Text style={s.joinBtnSmallText}>Join</Text>
            </TouchableOpacity>
          )}
        </SafeAreaView>
      </View>

      <View style={s.profileSection}>
        <View style={s.avatarBox}>
          <MaterialIcons name="groups" size={40} color="#ffffff" />
        </View>
        <Text style={s.title}>{community.name}</Text>
        <Text style={s.metaText}>{community.memberCount || community.members?.length || 0} Members</Text>
      </View>

      {/* Tabs */}
      <View style={s.tabRow}>
        {TABS.map(tab => (
          <TouchableOpacity
            key={tab}
            onPress={() => setActiveTab(tab)}
            style={[s.tab, activeTab === tab && s.tabActive]}
          >
            <Text style={[s.tabText, activeTab === tab && s.tabTextActive]}>{tab}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Tab Content */}
      <View style={s.content}>
        {activeTab === 'Channels' && (
          <FlatList
            data={community.channels || []}
            keyExtractor={(item, i) => item._id || String(i)}
            ListEmptyComponent={<Text style={s.emptyText}>No channels available.</Text>}
            renderItem={({ item }) => {
              const isVoiceChannel = item.type === 'voice' || item.channelType === 'voice';
              return (
                <TouchableOpacity
                  style={s.channelRow}
                  onPress={() => {
                    if (!isMember) {
                      showInfo('You must join this community to view and participate in channels.');
                      return;
                    }
                    const channelId = item._id || item.id;
                    if (!channelId) return;
                    if (isVoiceChannel) {
                      router.push(`/voice-room/${channelId}?roomName=${encodeURIComponent(item.name || 'Voice Channel')}` as any);
                    } else {
                      router.push(`/(tabs)/chats/groups/${channelId}` as any);
                    }
                  }}
                >
                  <MaterialIcons name={isVoiceChannel ? 'volume-up' : 'tag'} size={20} color="#64748b" />
                  <View style={{ flex: 1 }}>
                    <Text style={s.channelName}>{item.name || 'general'}</Text>
                    {item.description && <Text style={s.channelDesc} numberOfLines={1}>{item.description}</Text>}
                  </View>
                  {!isMember && <MaterialIcons name="lock" size={16} color="#64748b" />}
                </TouchableOpacity>
              );
            }}
          />
        )}

        {activeTab === 'Members' && (
          <FlatList
            data={community.members || []}
            keyExtractor={(item, i) => item._id || item.user?._id || String(i)}
            numColumns={2}
            columnWrapperStyle={{ gap: 12 }}
            contentContainerStyle={{ gap: 12 }}
            ListEmptyComponent={<Text style={s.emptyText}>No members visible.</Text>}
            renderItem={({ item }) => {
              const u = item.user || item;
              return (
                <TouchableOpacity
                  style={s.memberCard}
                  activeOpacity={0.7}
                  onPress={() => navigateToProfile(u)}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${u.name || 'member'}'s profile`}
                  accessibilityHint="Navigates to member profile"
                >
                  <View style={s.memberAvatar}>
                    <Text style={s.memberAvatarText}>{(u.name || 'U').substring(0,2).toUpperCase()}</Text>
                  </View>
                  <Text style={s.memberName} numberOfLines={1}>{u.name}</Text>
                  <Text style={s.memberRole}>{item.role || 'Member'}</Text>
                </TouchableOpacity>
              );
            }}
          />
        )}

        {activeTab === 'About' && (
          <View style={s.aboutBox}>
            <Text style={s.aboutLabel}>Description</Text>
            <Text style={s.aboutText}>{community.description || 'No description provided.'}</Text>
            
            <View style={{ marginTop: 24 }}>
              <Text style={s.aboutLabel}>Category</Text>
              <View style={s.badge}>
                <Text style={s.badgeText}>{community.category || 'General'}</Text>
              </View>
            </View>

            <View style={{ marginTop: 24 }}>
              <Text style={s.aboutLabel}>Privacy</Text>
              <View style={s.badge}>
                <Text style={s.badgeText}>{community.isPrivate ? 'Private' : 'Public'}</Text>
              </View>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const GLASS = {
  backgroundColor: 'rgba(15, 23, 42, 0.75)',
  borderWidth: 1,
  borderColor: 'rgba(255, 255, 255, 0.1)',
};

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },
  coverImageWrap: { height: 160, backgroundColor: '#1e3a8a', position: 'relative' },
  coverOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(9, 13, 22, 0.4)' },
  headerNav: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, marginTop: Platform.OS === 'android' ? 10 : 0 },
  iconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' },
  joinBtnSmall: { backgroundColor: '#1d4ed8', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 14 },
  joinBtnSmallText: { color: '#ffffff', fontWeight: 'bold', fontSize: 12 },
  joinedBadgeSmall: { backgroundColor: 'rgba(15, 23, 42, 0.75)', borderWidth: 1, borderColor: '#3b82f6', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
  joinedBadgeSmallText: { color: '#60a5fa', fontWeight: 'bold', fontSize: 12 },
  profileSection: { alignItems: 'center', marginTop: -40, paddingHorizontal: 16 },
  avatarBox: { width: 80, height: 80, borderRadius: 24, backgroundColor: '#3b82f6', borderWidth: 4, borderColor: '#090d16', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#ffffff', fontSize: 22, fontWeight: 'bold', marginTop: 10, textAlign: 'center' },
  metaText: { color: '#94a3b8', fontSize: 13, marginTop: 4 },
  tabRow: { flexDirection: 'row', marginHorizontal: 16, marginTop: 20, marginBottom: 12, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, padding: 4 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 10 },
  tabActive: { backgroundColor: '#1d4ed8' },
  tabText: { color: '#94a3b8', fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: '#ffffff' },
  content: { flex: 1, paddingHorizontal: 16 },
  channelRow: { flexDirection: 'row', alignItems: 'center', ...GLASS, borderRadius: 16, padding: 14, gap: 12, marginBottom: 10 },
  channelName: { color: '#ffffff', fontWeight: 'bold', fontSize: 15 },
  channelDesc: { color: '#64748b', fontSize: 12, marginTop: 2 },
  memberCard: { flex: 1, ...GLASS, borderRadius: 16, padding: 16, alignItems: 'center', gap: 8 },
  memberAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#6366f1', alignItems: 'center', justifyContent: 'center' },
  memberAvatarText: { color: '#ffffff', fontWeight: 'bold', fontSize: 16 },
  memberName: { color: '#e2e8f0', fontSize: 13, fontWeight: '600', textAlign: 'center' },
  memberRole: { color: '#94a3b8', fontSize: 11 },
  aboutBox: { ...GLASS, borderRadius: 20, padding: 20 },
  aboutLabel: { color: '#94a3b8', fontSize: 12, fontWeight: 'bold', textTransform: 'uppercase', marginBottom: 8 },
  aboutText: { color: '#e2e8f0', fontSize: 14, lineHeight: 22 },
  badge: { alignSelf: 'flex-start', backgroundColor: 'rgba(59,130,246,0.15)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(59,130,246,0.3)' },
  badgeText: { color: '#60a5fa', fontSize: 12, fontWeight: 'bold' },
  emptyText: { color: '#64748b', textAlign: 'center', marginTop: 40, fontSize: 14 },
});
