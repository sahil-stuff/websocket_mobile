import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator, Image, TouchableOpacity, RefreshControl, Dimensions } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { fetchFeed } from '../../features/post/postSlice';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { SOCKET_SERVER_URL } from '../../core/api/endpoints';
import CreatePostModal from './CreatePostModal';
import CommentsModal from '../post/CommentsModal';

import { useTheme } from '../../hooks/useTheme';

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

  const getFullUrl = (path: string) => {
    if (!path) return '';
    if (path.startsWith('http')) return path;
    return `${SOCKET_SERVER_URL}/${path}`;
  };

  const renderPost = ({ item }: { item: any }) => (
    <View style={[styles.postCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
      <View style={styles.postHeader}>
        <View style={styles.userInfo}>
          <Image 
            source={{ uri: getFullUrl(item.author?.avatar) || 'https://api.dicebear.com/7.x/avataaars/svg?seed=fallback' }} 
            style={[styles.avatar, { backgroundColor: colors.subCardBg }]} 
          />
          <View>
            <Text style={[styles.userName, { color: colors.textPrimary }]}>{item.author?.name || 'Unknown'}</Text>
            <Text style={[styles.timeAgo, { color: colors.textMuted }]}>{new Date(item.createdAt).toLocaleDateString()}</Text>
          </View>
        </View>
        <TouchableOpacity>
          <Feather name="more-horizontal" size={20} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
      
      {item.content ? <Text style={[styles.content, { color: colors.textSecondary }]}>{item.content}</Text> : null}
      
      {item.mediaUrl && (
        <Image source={{ uri: getFullUrl(item.mediaUrl) }} style={styles.mediaImage} />
      )}

      <View style={[styles.actions, { borderTopColor: colors.rowBorder }]}>
        <TouchableOpacity style={styles.actionBtn}>
          <Feather name="heart" size={20} color={colors.textMuted} />
          <Text style={[styles.actionText, { color: colors.textSecondary }]}>{item.likes?.length || 0}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionBtn} onPress={() => openComments(item._id || item.id)}>
          <Feather name="message-circle" size={20} color={colors.textMuted} />
          <Text style={[styles.actionText, { color: colors.textSecondary }]}>{item.comments?.length || 0}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionBtn}>
          <Feather name="share-2" size={20} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
    </View>
  );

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
