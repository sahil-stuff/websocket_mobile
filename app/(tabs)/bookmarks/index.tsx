import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, FlatList,
  StyleSheet, Platform, StatusBar, ActivityIndicator, Modal, TextInput, Switch,
  Dimensions
} from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons, Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';
import { socketClient } from '../../../src/core/socket/socketClient';
import { useDispatch, useSelector } from 'react-redux';
import { 
  fetchVoiceChannelBookmarks, 
  removeVoiceChannelBookmark 
} from '../../../src/features/voice/voiceSlice';

import { useTheme } from '../../../src/hooks/useTheme';
import { useToast } from '../../../src/context/ToastContext';

const { width } = Dimensions.get('window');

export default function BookmarksScreen() {
  const router = useRouter();
  const dispatch = useDispatch();
  const { isDark, colors } = useTheme();
  const { showSuccess, showError } = useToast();
  const { bookmarks, loading: bookmarksLoading, error: bookmarksError } = useSelector((state: any) => state.voice);
  
  const [refreshing, setRefreshing] = useState(false);

  const fetchBookmarks = () => {
    dispatch(fetchVoiceChannelBookmarks() as any);
  };

  useEffect(() => {
    fetchBookmarks();
  }, [dispatch]);

  const handleRemoveBookmark = async (channelId: string) => {
    try {
      await dispatch(removeVoiceChannelBookmark(channelId) as any).unwrap();
    } catch (err: any) {
      showError(err.response?.data?.message || 'Could not remove bookmark');
    }
  };

  const handleJoinBookmarkedChannel = async (channel: any) => {
    try {
      const res = await axiosClient.post(ENDPOINTS.VOICE.JOIN(channel._id));
      const joinedChannel = res.data.data || res.data;
      socketClient.getSocket()?.emit('voice-channel:join-room', joinedChannel._id);
      router.push(`/voice-room/${joinedChannel._id}?roomName=${encodeURIComponent(joinedChannel.name)}` as any);
    } catch (err: any) {
      showError(err.response?.data?.message || 'Could not join channel');
    }
  };

  if (bookmarksLoading && bookmarks.length === 0) {
    return (
      <View style={[styles.centeredLoader, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color="#3b82f6" />
        <Text style={[styles.loaderText, { color: colors.textMuted }]}>Loading bookmarks...</Text>
      </View>
    );
  }

  if (bookmarksError) {
    return (
      <View style={[styles.emptyState, { backgroundColor: colors.bg }]}>
        <Text style={[styles.emptyStateTitle, { color: colors.textPrimary }]}>Error Loading Bookmarks</Text>
        <Text style={[styles.emptyStateSub, { color: colors.textMuted }]}>{bookmarksError}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <StatusBar barStyle={colors.statusBar} />
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.headerBorder }]}>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Bookmarked Voice Channels</Text>
        <TouchableOpacity onPress={() => router.back()} style={[styles.headerBackBtn, { backgroundColor: colors.iconBg }]}>
          <MaterialIcons name="arrow-back" size={24} color={colors.iconColor} />
        </TouchableOpacity>
      </View>

      {bookmarks.length === 0 ? (
        <View style={styles.emptyState}>
          <MaterialIcons name="bookmark-border" size={64} color={colors.textMuted} />
          <Text style={[styles.emptyStateTitle, { color: colors.textPrimary }]}>No Bookmarked Channels</Text>
          <Text style={[styles.emptyStateSub, { color: colors.textMuted }]}>
            Bookmark voice channels to see them here
          </Text>
        </View>
      ) : (
        <FlatList
          data={bookmarks}
          keyExtractor={item => item.id || item._id}
          renderItem={({ item }) => {
            const channel = item.channel || item;
            return (
              <View style={[styles.bookmarkItem, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder, borderWidth: 1 }]}>
                <View style={styles.bookmarkInfo}>
                  <View style={styles.bookmarkAvatar}>
                    <Text style={styles.avatarText}>
                      {(channel.name || 'C').charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.bookmarkDetails}>
                    <Text style={[styles.bookmarkTitle, { color: colors.textPrimary }]}>{channel.name}</Text>
                    <View style={styles.bookmarkMeta}>
                      <Text style={[styles.bookmarkParticipants, { color: colors.textMuted }]}>
                        {channel.participantCount || 0}/{channel.maxParticipants || 50} •
                      </Text>
                      <Text style={styles.bookmarkStatus}>
                        {channel.isPublic ? 'Public' : 'Private'}
                      </Text>
                    </View>
                    {channel.description && (
                      <Text style={[styles.bookmarkDescription, { color: colors.textSecondary }]}>
                        {channel.description}
                      </Text>
                    )}
                  </View>
                </View>
                <View style={styles.bookmarkActions}>
                  <TouchableOpacity 
                    onPress={() => handleJoinBookmarkedChannel(channel)}
                    style={styles.joinBookmarkBtn}
                  >
                    <MaterialIcons name="volunteer-activism" size={20} color="#fff" />
                    <Text style={styles.joinBookmarkText}>Join</Text>
                  </TouchableOpacity>
                  <TouchableOpacity 
                    onPress={() => handleRemoveBookmark(channel._id)}
                    style={styles.removeBookmarkBtn}
                  >
                    <MaterialIcons name="bookmark-border" size={20} color="#ef4444" />
                    <Text style={styles.removeBookmarkText}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: Platform.OS === 'android' ? (StatusBar.currentHeight || 0) + 16 : 16,
    backgroundColor: '#0f172a',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  headerTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
  headerBackBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  centeredLoader: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loaderText: {
    color: '#94a3b8',
    marginTop: 12,
    fontSize: 14,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  emptyStateTitle: {
    color: '#f8fafc',
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 12,
  },
  emptyStateSub: {
    color: '#64748b',
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  bookmarkItem: {
    backgroundColor: '#1e293b',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  bookmarkInfo: {
    flex: 1,
    marginRight: 12,
  },
  bookmarkAvatar: {
    width: 48,
    height: 48,
    backgroundColor: '#8b5cf6',
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  bookmarkDetails: {
    flex: 1,
  },
  bookmarkTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  bookmarkMeta: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  bookmarkParticipants: {
    color: '#94a3b8',
    fontSize: 12,
  },
  bookmarkStatus: {
    color: '#3b82f6',
    fontSize: 12,
    fontWeight: '500',
    marginLeft: 8,
  },
  bookmarkDescription: {
    color: '#cbd5e1',
    fontSize: 12,
    lineHeight: 16,
  },
  bookmarkActions: {
    flexDirection: 'column',
    justifyContent: 'space-between',
  },
  joinBookmarkBtn: {
    backgroundColor: '#3b82f6',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    marginBottom: 8,
  },
  removeBookmarkBtn: {
    backgroundColor: 'transparent',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  joinBookmarkText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  removeBookmarkText: {
    color: '#ef4444',
    fontSize: 12,
    fontWeight: '600',
  },
});