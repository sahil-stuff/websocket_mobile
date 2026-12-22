import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, ActivityIndicator, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import ModalWrapper from '../ui/ModalWrapper';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';
import { useToast } from '../../context/ToastContext';
import { UserIdentity } from '../common/UserIdentity';
import { useUserProfileNavigation } from '../../hooks/useUserProfileNavigation';

interface CommentsModalProps {
  visible: boolean;
  onClose: () => void;
  postId: string | null;
  onCommentAdded?: () => void;
}

export default function CommentsModal({ visible, onClose, postId, onCommentAdded }: CommentsModalProps) {
  const [comments, setComments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { showError, showSuccess } = useToast();
  const { navigateToProfile } = useUserProfileNavigation();

  const handleAuthorPress = (author: any) => {
    onClose();
    setTimeout(() => {
      navigateToProfile(author);
    }, 50);
  };

  useEffect(() => {
    if (visible && postId) {
      fetchComments(true);
    }
  }, [visible, postId]);

  const fetchComments = async (silent = false) => {
    if (!postId) return;
    try {
      if (!silent) setLoading(true);
      const res = await axiosClient.get(ENDPOINTS.POSTS.COMMENTS(postId));
      const data = res.data.data || res.data;
      setComments(Array.isArray(data) ? data : (data.comments || []));
    } catch (err) {
      console.log('Error fetching comments', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleAddComment = async () => {
    if (!postId || !newComment.trim()) return;
    try {
      setSubmitting(true);
      await axiosClient.post(ENDPOINTS.POSTS.COMMENTS(postId), { content: newComment.trim() });
      setNewComment('');
      showSuccess('Comment added!');
      fetchComments(true);
      if (onCommentAdded) onCommentAdded();
    } catch (err: any) {
      showError(err.response?.data?.message || 'Failed to add comment');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalWrapper visible={visible} onClose={onClose} title="Comments">
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        {loading ? (
          <ActivityIndicator color="#3b82f6" style={{ marginVertical: 20 }} />
        ) : (
          <FlatList
            data={comments}
            keyExtractor={(item, index) => item._id || index.toString()}
            ListEmptyComponent={<Text style={styles.emptyText}>No comments yet. Start the conversation!</Text>}
            renderItem={({ item }) => {
              const commentUser = item.user || item.author;
              return (
                <View style={styles.commentItem}>
                  <View style={{ marginBottom: 4 }}>
                    <UserIdentity
                      user={commentUser}
                      showAvatar={true}
                      avatarSize="xs"
                      showHandle={true}
                      clickable={true}
                      onPress={() => handleAuthorPress(commentUser)}
                      nameStyle={styles.commentAuthor}
                      handleStyle={styles.commentHandle}
                    />
                  </View>
                  <Text style={styles.commentText}>{item.content}</Text>
                </View>
              );
            }}
            style={{ maxHeight: 350 }}
          />
        )}

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder="Add a comment..."
            placeholderTextColor="#64748b"
            value={newComment}
            onChangeText={setNewComment}
          />
          <TouchableOpacity 
            style={[styles.sendBtn, !newComment.trim() && styles.sendBtnDisabled]} 
            onPress={handleAddComment}
            disabled={submitting || !newComment.trim()}
          >
            {submitting ? <ActivityIndicator size="small" color="#fff" /> : <MaterialIcons name="send" size={20} color="#fff" />}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </ModalWrapper>
  );
}

const styles = StyleSheet.create({
  emptyText: { color: '#64748b', textAlign: 'center', marginVertical: 20, fontSize: 14 },
  commentItem: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  commentAuthor: { color: '#94a3b8', fontSize: 12, fontWeight: 'bold' },
  commentHandle: { color: '#64748b', fontSize: 11, marginLeft: 4 },
  commentText: { color: '#f8fafc', fontSize: 14, marginTop: 2 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)' },
  input: { flex: 1, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, color: '#fff', fontSize: 14 },
  sendBtn: { backgroundColor: '#3b82f6', width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
  sendBtnDisabled: { backgroundColor: '#1e293b' }
});
