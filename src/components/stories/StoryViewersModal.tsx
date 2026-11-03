import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, Image, TouchableOpacity, ActivityIndicator } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { ModalWrapper } from '../ui/ModalWrapper';
import { useTheme } from '../../hooks/useTheme';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';
import { getMediaUrl } from '../../utils/mediaUtils';
import { useUserProfileNavigation } from '../../hooks/useUserProfileNavigation';

interface StoryViewersModalProps {
  visible: boolean;
  storyId: string | null;
  onClose: () => void;
  onNavigate?: () => void;
}

export default function StoryViewersModal({ visible, storyId, onClose, onNavigate }: StoryViewersModalProps) {
  const { colors, isDark } = useTheme();
  const { navigateToProfile } = useUserProfileNavigation();
  const [loading, setLoading] = useState<boolean>(true);
  const [viewers, setViewers] = useState<any[]>([]);
  const [viewsCount, setViewsCount] = useState<number>(0);

  useEffect(() => {
    if (visible && storyId) {
      fetchStoryViewers();
    }
  }, [visible, storyId]);

  const fetchStoryViewers = async () => {
    if (!storyId) return;
    setLoading(true);
    try {
      const response = await axiosClient.get(ENDPOINTS.STORIES.VIEW(storyId));
      const data = response.data?.data || response.data || {};
      const viewsList = data.views || [];
      setViewers(Array.isArray(viewsList) ? viewsList : []);
      setViewsCount(data.viewsCount || data.uniqueViewsCount || viewsList.length || 0);
    } catch (err) {
      console.error('Failed to fetch story viewers:', err);
    } finally {
      setLoading(false);
    }
  };

  const initials = (name: string) => name ? name.substring(0, 2).toUpperCase() : 'U';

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

  const handleNavigateToUser = (userObj: any) => {
    if (!userObj) return;
    if (onNavigate) {
      onNavigate();
    } else {
      onClose();
    }
    setTimeout(() => {
      navigateToProfile(userObj, { rootStack: true });
    }, 50);
  };

  return (
    <ModalWrapper
      visible={visible}
      onClose={onClose}
      title={`Story Viewers (${viewsCount})`}
      position="bottom"
    >
      <View style={s.container}>
        {loading ? (
          <View style={s.loadingBox}>
            <ActivityIndicator size="small" color="#3b82f6" />
            <Text style={[s.loadingText, { color: colors.textMuted }]}>Loading viewers...</Text>
          </View>
        ) : viewers.length === 0 ? (
          <View style={s.emptyBox}>
            <MaterialIcons name="visibility-off" size={40} color={colors.textMuted} />
            <Text style={[s.emptyTitle, { color: colors.textPrimary }]}>No views yet</Text>
            <Text style={[s.emptySub, { color: colors.textMuted }]}>
              People who view your story will appear here.
            </Text>
          </View>
        ) : (
          <FlatList
            data={viewers}
            style={{ maxHeight: 360 }}
            keyExtractor={(item, index) => item._id || item.user?._id || String(index)}
            renderItem={({ item }) => {
              const u = item.user || item;
              const viewedAt = item.timestamp || item.viewedAt || item.createdAt;
              const avatarUrl = u.avatar?.url || u.avatar;

              return (
                <View style={[s.viewerRow, { backgroundColor: colors.subCardBg }]}>
                  <TouchableOpacity
                    style={s.userLeft}
                    onPress={() => handleNavigateToUser(u)}
                    activeOpacity={0.7}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel={`View ${u.name || u.handle || 'user'}'s profile`}
                  >
                    <View style={s.avatar}>
                      {avatarUrl ? (
                        <Image source={{ uri: getMediaUrl(avatarUrl) }} style={s.avatarImg} />
                      ) : (
                        <Text style={s.avatarText}>{initials(u.name || u.handle || 'U')}</Text>
                      )}
                    </View>
                    <View>
                      <Text style={[s.userName, { color: colors.textPrimary }]}>{u.name || u.handle || 'User'}</Text>
                      <Text style={[s.timeText, { color: colors.textMuted }]}>
                        {viewedAt ? timeAgo(viewedAt) : 'Viewed'}
                      </Text>
                    </View>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[s.profileBtn, { backgroundColor: 'rgba(59, 130, 246, 0.12)' }]}
                    onPress={() => handleNavigateToUser(u)}
                    activeOpacity={0.7}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel={`View profile for ${u.name || u.handle || 'user'}`}
                  >
                    <Text style={s.profileBtnText}>Profile</Text>
                  </TouchableOpacity>
                </View>
              );
            }}
          />
        )}
      </View>
    </ModalWrapper>
  );
}

const s = StyleSheet.create({
  container: { paddingBottom: 16 },
  loadingBox: { padding: 30, alignItems: 'center', gap: 10 },
  loadingText: { fontSize: 13 },
  emptyBox: { padding: 30, alignItems: 'center', gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: 'bold', marginTop: 6 },
  emptySub: { fontSize: 13, textAlign: 'center' },
  viewerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 14,
    marginBottom: 8,
  },
  userLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#3b82f6',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  userName: { fontSize: 14, fontWeight: 'bold' },
  timeText: { fontSize: 11, marginTop: 2 },
  profileBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 12,
  },
  profileBtnText: { color: '#3b82f6', fontSize: 12, fontWeight: 'bold' },
});
