import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator, Image, TouchableOpacity, RefreshControl, Dimensions } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { fetchFeed } from '../../features/post/postSlice';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { Video, ResizeMode } from 'expo-av';
import { getMediaUrl } from '../../utils/mediaUtils';
import { useTheme } from '../../hooks/useTheme';
import CreatePostModal from './CreatePostModal';
import CommentsModal from './CommentsModal';

const { width } = Dimensions.get('window');

export default function PostsScreen() {
  const dispatch = useDispatch<any>();
  const { isDark, colors } = useTheme();
  const { feed, isLoading } = useSelector((state: any) => state.post);
  const [refreshing, setRefreshing] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [commentsVisible, setCommentsVisible] = useState(false);

  const openComments = (id: string) => {
    setSelectedPostId(id);
    setCommentsVisible(true);
  };

  useEffect(() => {
    dispatch(fetchFeed());
  }, [dispatch]);

  const onRefresh = async () => {
    setRefreshing(true);
    await dispatch(fetchFeed());
    setRefreshing(false);
  };

  const renderPost = ({ item }: { item: any }) => {
    const avatarUri = getMediaUrl(item.author?.avatar?.url || item.author?.avatar) || 'https://api.dicebear.com/7.x/avataaars/svg?seed=fallback';
    const mediaList = item.media && item.media.length > 0 
      ? item.media 
      : (item.mediaUrl ? [{ url: item.mediaUrl, type: item.mediaType || (item.mediaUrl.match(/\.(mp4|mov|webm|avi)$/i) ? 'video' : 'image') }] : []);

    return (
      <View style={[styles.postCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
        <View style={styles.postHeader}>
          <View style={styles.userInfo}>
            <Image 
              source={{ uri: avatarUri }} 
              style={[styles.avatar, { backgroundColor: colors.subCardBg }]} 
            />
            <View>
              <Text style={[styles.userName, { color: colors.textPrimary }]}>{item.author?.name || 'Unknown'}</Text>
              <Text style={[styles.timeAgo, { color: colors.textMuted }]}>{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ''}</Text>
            </View>
          </View>
          <TouchableOpacity>
            <Feather name="more-horizontal" size={20} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
        
        {item.content ? <Text style={[styles.content, { color: colors.textSecondary }]}>{item.content}</Text> : null}
        
        {mediaList.length > 0 && (
          <View style={{ marginBottom: 12, borderRadius: 12, overflow: 'hidden', gap: 8 }}>
            {mediaList.map((m: any, idx: number) => {
              const src = getMediaUrl(m.url || m);
              const isVideo = m.type === 'video' || (typeof m.url === 'string' && m.url.match(/\.(mp4|mov|webm|avi|mkv)$/i));

              if (isVideo) {
                return (
                  <View key={idx} style={{ width: width - 64, height: 250, backgroundColor: '#000', borderRadius: 12, overflow: 'hidden' }}>
                    <Video
                      source={{ uri: src }}
                      style={{ width: '100%', height: '100%' }}
                      useNativeControls
                      resizeMode={ResizeMode.CONTAIN}
                      isLooping
                    />
                  </View>
                );
              } else {
                return (
                  <Image 
                    key={idx} 
                    source={{ uri: src }} 
                    style={styles.mediaImage} 
                  />
                );
              }
            })}
          </View>
        )}

        <View style={[styles.actions, { borderTopColor: colors.rowBorder }]}>
          <TouchableOpacity style={styles.actionBtn}>
            <Feather name="heart" size={20} color={colors.textMuted} />
            <Text style={[styles.actionText, { color: colors.textSecondary }]}>
              {typeof item.likesCount === 'number' ? item.likesCount : (typeof item.likeCount === 'number' ? item.likeCount : (Array.isArray(item.likes) ? item.likes.length : (typeof item.likes === 'number' ? item.likes : 0)))}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionBtn} onPress={() => openComments(item._id || item.id)}>
            <Feather name="message-circle" size={20} color={colors.textMuted} />
            <Text style={[styles.actionText, { color: colors.textSecondary }]}>
              {typeof item.commentsCount === 'number' ? item.commentsCount : (typeof item.commentCount === 'number' ? item.commentCount : (Array.isArray(item.comments) ? item.comments.length : (typeof item.comments === 'number' ? item.comments : 0)))}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionBtn}>
            <Feather name="share-2" size={14} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      {isLoading && !refreshing && feed.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#3b82f6" />
        </View>
      ) : (
        <FlatList
          data={feed}
          keyExtractor={(item, index) => item._id?.toString() || `post-${index}`}
          renderItem={renderPost}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#3b82f6" />}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>No posts yet. Be the first to post!</Text>
            </View>
          }
        />
      )}

      <TouchableOpacity style={styles.fab} onPress={() => setModalVisible(true)}>
        <MaterialIcons name="edit" size={24} color="#fff" />
      </TouchableOpacity>

      <CreatePostModal visible={modalVisible} onClose={() => setModalVisible(false)} />
      
      <CommentsModal 
        visible={commentsVisible} 
        onClose={() => setCommentsVisible(false)} 
        postId={selectedPostId} 
        onCommentAdded={onRefresh}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyText: { color: '#64748b', fontSize: 16 },
  listContent: { padding: 16, paddingBottom: 100 },
  postCard: { backgroundColor: '#0f172a', borderRadius: 16, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)' },
  postHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  userInfo: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#1e293b' },
  userName: { color: '#f8fafc', fontSize: 16, fontWeight: '600' },
  timeAgo: { color: '#64748b', fontSize: 12, marginTop: 2 },
  content: { color: '#cbd5e1', fontSize: 15, lineHeight: 22, marginBottom: 12 },
  mediaImage: { width: width - 64, height: 250, borderRadius: 12, marginBottom: 12, resizeMode: 'cover' },
  actions: { flexDirection: 'row', gap: 24, marginTop: 8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)', paddingTop: 16 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionText: { color: '#94a3b8', fontSize: 14, fontWeight: '500' },
  fab: { position: 'absolute', bottom: 24, right: 24, width: 56, height: 56, borderRadius: 28, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center', shadowColor: '#3b82f6', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 8 }
});
