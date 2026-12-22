import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, TextInput, FlatList, KeyboardAvoidingView, Platform, ActivityIndicator, Keyboard } from 'react-native';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';
import { useUserProfileNavigation } from '../../hooks/useUserProfileNavigation';
import { UserIdentity } from '../common/UserIdentity';

interface CommentsModalProps {
  visible: boolean;
  onClose: () => void;
  postId: string | null;
  onCommentAdded?: () => void;
}

export default function CommentsModal({ visible, onClose, postId, onCommentAdded }: CommentsModalProps) {
  const [comments, setComments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [replyingTo, setReplyingTo] = useState<any>(null);
  const { navigateToProfile } = useUserProfileNavigation();

  const handleAuthorPress = (user: any) => {
    onClose();
    setTimeout(() => {
      navigateToProfile(user);
    }, 50);
  };

  useEffect(() => {
    if (visible && postId) {
      loadComments();
    } else {
      setComments([]);
      setText('');
      setReplyingTo(null);
    }
  }, [visible, postId]);

  const loadComments = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await axiosClient.get(ENDPOINTS.POSTS.COMMENTS(postId!));
      if (res.data.success) {
        setComments(res.data.data?.comments || res.data.comments || []);
      }
    } catch (error) {
      console.log('Failed to load comments:', error);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleSend = async () => {
    if (!text.trim()) return;
    setSubmitting(true);
    try {
      if (replyingTo) {
        await axiosClient.post(ENDPOINTS.POSTS.COMMENT_REPLY(postId!, replyingTo._id), { content: text.trim() });
      } else {
        await axiosClient.post(ENDPOINTS.POSTS.COMMENTS(postId!), { content: text.trim() });
      }
      setText('');
      setReplyingTo(null);
      Keyboard.dismiss();
      await loadComments(true);
      if (onCommentAdded) onCommentAdded();
    } catch (e) {
      console.log('Send comment error', e);
    } finally {
      setSubmitting(false);
    }
  };

  const toggleLike = async (commentId: string) => {
    try {
      await axiosClient.post(ENDPOINTS.POSTS.COMMENT_LIKE(postId!, commentId));
      await loadComments(true);
    } catch (e) {
      console.log(e);
    }
  };

  const renderItem = ({ item }: { item: any }) => (
    <View style={s.commentRow}>
      <View style={s.commentContent}>
        <UserIdentity
          user={item.user}
          avatarSize="xs"
          showAvatar={true}
          showHandle={true}
          clickable={true}
          onPress={() => handleAuthorPress(item.user)}
          nameStyle={s.authorName}
          handleStyle={{ fontSize: 11, color: '#64748b', marginLeft: 4 }}
        />
        <Text style={[s.commentBody, { marginTop: 4 }]}>{item.content}</Text>
        <View style={s.commentActions}>
          <Text style={s.timeText}>{new Date(item.createdAt).toLocaleDateString()}</Text>
          <TouchableOpacity onPress={() => setReplyingTo(item)}>
            <Text style={s.replyText}>Reply</Text>
          </TouchableOpacity>
        </View>
        
        {/* Replies (Instagram 2-level flat nesting with avatar, profile link, reply & like) */}
        {item.replies && item.replies.map((reply: any) => (
          <View key={reply._id} style={s.replyRow}>
            <View style={s.commentContent}>
              <UserIdentity
                user={reply.user}
                avatarSize="xs"
                showAvatar={true}
                showHandle={true}
                clickable={true}
                onPress={() => handleAuthorPress(reply.user)}
                nameStyle={s.authorName}
                handleStyle={{ fontSize: 11, color: '#64748b', marginLeft: 4 }}
              />
              <Text style={[s.commentBody, { marginTop: 3 }]}>{reply.content}</Text>
              <View style={s.commentActions}>
                <Text style={s.timeText}>{new Date(reply.createdAt).toLocaleDateString()}</Text>
                <TouchableOpacity
                  onPress={() => {
                    setReplyingTo(item);
                    const handle = reply.user?.handle;
                    if (handle) setText(`@${handle} `);
                  }}
                >
                  <Text style={s.replyText}>Reply</Text>
                </TouchableOpacity>
              </View>
            </View>
            <View style={s.likeCol}>
              <TouchableOpacity onPress={() => toggleLike(reply._id)}>
                <MaterialIcons name={reply.isLiked ? 'favorite' : 'favorite-border'} size={14} color={reply.isLiked ? '#ef4444' : '#64748b'} />
              </TouchableOpacity>
              <Text style={s.likeCount}>{reply.likeCount ?? reply.likes?.length ?? 0}</Text>
            </View>
          </View>
        ))}
      </View>
      
      <View style={s.likeCol}>
        <TouchableOpacity onPress={() => toggleLike(item._id)}>
          <MaterialIcons name={item.isLiked ? "favorite" : "favorite-border"} size={16} color={item.isLiked ? "#ef4444" : "#64748b"} />
        </TouchableOpacity>
        <Text style={s.likeCount}>{item.likes?.length || 0}</Text>
      </View>
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView 
        style={s.overlay} 
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={s.sheet}>
          <View style={s.header}>
            <Text style={s.title}>Comments</Text>
            <TouchableOpacity onPress={onClose} style={s.closeBtn}>
              <MaterialIcons name="close" size={24} color="#fff" />
            </TouchableOpacity>
          </View>

          {loading ? (
            <ActivityIndicator size="large" color="#3b82f6" style={{ marginTop: 40 }} />
          ) : (
            <FlatList
              data={comments}
              keyExtractor={item => item._id}
              renderItem={renderItem}
              contentContainerStyle={{ padding: 16 }}
              ListEmptyComponent={<Text style={s.emptyText}>No comments yet. Be the first!</Text>}
            />
          )}

          <View style={s.inputContainer}>
            {replyingTo && (
              <View style={s.replyingToBar}>
                <Text style={s.replyingToText}>Replying to {replyingTo.user?.name}</Text>
                <TouchableOpacity onPress={() => setReplyingTo(null)}>
                  <MaterialIcons name="close" size={16} color="#94a3b8" />
                </TouchableOpacity>
              </View>
            )}
            <View style={s.inputRow}>
              <TextInput 
                style={s.input}
                placeholder="Write a comment..."
                placeholderTextColor="#64748b"
                value={text}
                onChangeText={setText}
                multiline
              />
              <TouchableOpacity style={s.sendBtn} onPress={handleSend} disabled={submitting || !text.trim()}>
                {submitting ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <MaterialIcons name="send" size={20} color={text.trim() ? '#3b82f6' : '#475569'} />
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { backgroundColor: '#1e293b', height: '75%', borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden' },
  header: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  title: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  closeBtn: { position: 'absolute', right: 16 },
  emptyText: { color: '#64748b', textAlign: 'center', marginTop: 40 },
  
  commentRow: { flexDirection: 'row', marginBottom: 20 },
  commentAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  avatarText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  commentContent: { flex: 1 },
  authorName: { color: '#e2e8f0', fontWeight: 'bold', fontSize: 13, marginBottom: 2 },
  commentBody: { color: '#cbd5e1', fontSize: 14, lineHeight: 20 },
  commentActions: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 6 },
  timeText: { color: '#64748b', fontSize: 12 },
  replyText: { color: '#64748b', fontSize: 12, fontWeight: 'bold' },
  likeCol: { alignItems: 'center', marginLeft: 12 },
  likeCount: { color: '#64748b', fontSize: 11, marginTop: 4 },
  
  replyRow: { flexDirection: 'row', marginTop: 12 },
  replyAvatar: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#475569', justifyContent: 'center', alignItems: 'center', marginRight: 8 },
  replyAvatarText: { color: '#fff', fontWeight: 'bold', fontSize: 10 },
  
  inputContainer: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)', backgroundColor: '#0f172a' },
  replyingToBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, backgroundColor: 'rgba(59, 130, 246, 0.1)' },
  replyingToText: { color: '#3b82f6', fontSize: 12, fontWeight: 'bold' },
  inputRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  input: { flex: 1, backgroundColor: '#1e293b', borderRadius: 20, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, color: '#fff', fontSize: 14, maxHeight: 100 },
  sendBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center', marginLeft: 8 },
});
