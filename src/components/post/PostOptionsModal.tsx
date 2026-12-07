import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Share } from 'react-native';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { ModalWrapper } from '../ui/ModalWrapper';
import { useTheme } from '../../hooks/useTheme';
import { useAlert } from '../../context/AlertContext';
import { useToast } from '../../context/ToastContext';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

interface PostOptionsModalProps {
  visible: boolean;
  post: any | null;
  currentUserId: string | undefined;
  onClose: () => void;
  onPostDeleted?: (postId: string) => void;
  onPostArchived?: (postId: string) => void;
  onPostUnarchived?: (postId: string) => void;
  onPostHidden?: (postId: string) => void;
  onOpenReportModal?: (postId: string) => void;
}

export default function PostOptionsModal({
  visible,
  post,
  currentUserId,
  onClose,
  onPostDeleted,
  onPostArchived,
  onPostUnarchived,
  onPostHidden,
  onOpenReportModal,
}: PostOptionsModalProps) {
  const { colors } = useTheme();
  const { showConfirm } = useAlert();
  const { showSuccess, showError } = useToast();

  if (!post) return null;

  const postId = post._id || post.id;
  const authorId = post.author?._id || post.author?.id || post.author;
  const isOwn = currentUserId && (authorId === currentUserId || post.author?.handle === currentUserId);

  const handleDelete = () => {
    onClose();
    showConfirm({
      title: 'Delete Post',
      message: 'Are you sure you want to delete this post? This action cannot be undone.',
      confirmText: 'Delete',
      isDestructive: true,
      onConfirm: async () => {
        try {
          const res = await axiosClient.delete(ENDPOINTS.POSTS.DELETE(postId));
          if (res.data?.success) {
            showSuccess('Post Deleted', 'Your post has been deleted successfully.');
            if (onPostDeleted) onPostDeleted(postId);
          } else {
            showError(res.data?.message || 'Failed to delete post.');
          }
        } catch (err: any) {
          showError(err.response?.data?.message || err.message || 'Error deleting post.');
        }
      },
    });
  };

  const handleArchive = () => {
    onClose();
    showConfirm({
      title: 'Archive Post',
      message: 'Archive this post? It will no longer appear in the public feed.',
      confirmText: 'Archive',
      onConfirm: async () => {
        try {
          const res = await axiosClient.patch(ENDPOINTS.POSTS.ARCHIVE(postId));
          if (res.data?.success) {
            showSuccess('Post Archived', 'The post was moved to your archive.');
            if (onPostArchived) onPostArchived(postId);
          } else {
            showError(res.data?.message || 'Failed to archive post.');
          }
        } catch (err: any) {
          showError(err.response?.data?.message || err.message || 'Error archiving post.');
        }
      },
    });
  };

  const handleUnarchive = () => {
    onClose();
    showConfirm({
      title: 'Unarchive Post',
      message: 'Restore this post? It will appear again on your profile and the public feed.',
      confirmText: 'Unarchive',
      onConfirm: async () => {
        try {
          const res = await axiosClient.patch(ENDPOINTS.POSTS.UNARCHIVE(postId));
          if (res.data?.success) {
            showSuccess('Post Unarchived', 'The post was restored.');
            if (onPostUnarchived) onPostUnarchived(postId);
          } else {
            showError(res.data?.message || 'Failed to unarchive post.');
          }
        } catch (err: any) {
          showError(err.response?.data?.message || err.message || 'Error unarchiving post.');
        }
      },
    });
  };

  const handleHide = () => {
    onClose();
    showConfirm({
      title: 'Hide Post',
      message: 'Hide this post from your feed?',
      confirmText: 'Hide',
      onConfirm: async () => {
        try {
          const res = await axiosClient.patch(ENDPOINTS.POSTS.HIDE(postId));
          if (res.data?.success) {
            showSuccess('Post Hidden', 'You will no longer see this post.');
            if (onPostHidden) onPostHidden(postId);
          } else {
            showError(res.data?.message || 'Failed to hide post.');
          }
        } catch (err: any) {
          showError(err.response?.data?.message || err.message || 'Error hiding post.');
        }
      },
    });
  };

  const handleReport = () => {
    onClose();
    if (onOpenReportModal) {
      onOpenReportModal(postId);
    }
  };

  const handleBlockAuthor = () => {
    onClose();
    const authorName = post.author?.name || post.author?.handle || 'this user';
    showConfirm({
      title: `Block ${authorName}?`,
      message: 'They will no longer be able to follow you or see your posts.',
      confirmText: 'Block',
      isDestructive: true,
      onConfirm: async () => {
        try {
          if (authorId) {
            await axiosClient.post(ENDPOINTS.USERS.BLOCK(authorId));
            showSuccess('User Blocked', `${authorName} has been blocked.`);
            if (onPostHidden) onPostHidden(postId);
          }
        } catch (err: any) {
          showError(err.response?.data?.message || err.message || 'Failed to block user.');
        }
      },
    });
  };

  const handleShare = () => {
    onClose();
    Share.share({
      message: `Check out this post by ${post.author?.name || 'someone'}:\n\n"${post.content || ''}"`,
    });
  };

  return (
    <ModalWrapper
      visible={visible}
      onClose={onClose}
      title="Post Options"
      position="bottom"
    >
      <View style={s.container}>
        {isOwn ? (
          <>
            <TouchableOpacity style={s.optionItem} onPress={handleShare} activeOpacity={0.7}>
              <View style={[s.iconBox, { backgroundColor: 'rgba(59,130,246,0.12)' }]}>
                <Feather name="share-2" size={18} color="#3b82f6" />
              </View>
              <Text style={[s.optionText, { color: colors.textPrimary }]}>Share Post</Text>
            </TouchableOpacity>

            {post?.status === 'archived' ? (
              <TouchableOpacity style={s.optionItem} onPress={handleUnarchive} activeOpacity={0.7}>
                <View style={[s.iconBox, { backgroundColor: 'rgba(34,197,94,0.12)' }]}>
                  <MaterialIcons name="unarchive" size={18} color="#22c55e" />
                </View>
                <Text style={[s.optionText, { color: colors.textPrimary }]}>Unarchive Post</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={s.optionItem} onPress={handleArchive} activeOpacity={0.7}>
                <View style={[s.iconBox, { backgroundColor: 'rgba(245,158,11,0.12)' }]}>
                  <MaterialIcons name="archive" size={18} color="#f59e0b" />
                </View>
                <Text style={[s.optionText, { color: colors.textPrimary }]}>Archive Post</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity style={s.optionItem} onPress={handleDelete} activeOpacity={0.7}>
              <View style={[s.iconBox, { backgroundColor: 'rgba(239,68,68,0.12)' }]}>
                <MaterialIcons name="delete-outline" size={18} color="#ef4444" />
              </View>
              <Text style={[s.optionText, { color: '#ef4444' }]}>Delete Post</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <TouchableOpacity style={s.optionItem} onPress={handleShare} activeOpacity={0.7}>
              <View style={[s.iconBox, { backgroundColor: 'rgba(59,130,246,0.12)' }]}>
                <Feather name="share-2" size={18} color="#3b82f6" />
              </View>
              <Text style={[s.optionText, { color: colors.textPrimary }]}>Share Post</Text>
            </TouchableOpacity>

            <TouchableOpacity style={s.optionItem} onPress={handleHide} activeOpacity={0.7}>
              <View style={[s.iconBox, { backgroundColor: 'rgba(148,163,184,0.12)' }]}>
                <MaterialIcons name="visibility-off" size={18} color="#94a3b8" />
              </View>
              <Text style={[s.optionText, { color: colors.textPrimary }]}>Hide Post</Text>
            </TouchableOpacity>

            <TouchableOpacity style={s.optionItem} onPress={handleReport} activeOpacity={0.7}>
              <View style={[s.iconBox, { backgroundColor: 'rgba(245,158,11,0.12)' }]}>
                <MaterialIcons name="flag" size={18} color="#f59e0b" />
              </View>
              <Text style={[s.optionText, { color: '#f59e0b' }]}>Report Post</Text>
            </TouchableOpacity>

            <TouchableOpacity style={s.optionItem} onPress={handleBlockAuthor} activeOpacity={0.7}>
              <View style={[s.iconBox, { backgroundColor: 'rgba(239,68,68,0.12)' }]}>
                <MaterialIcons name="block" size={18} color="#ef4444" />
              </View>
              <Text style={[s.optionText, { color: '#ef4444' }]}>
                Block {post.author?.name || 'User'}
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </ModalWrapper>
  );
}

const s = StyleSheet.create({
  container: { gap: 8, paddingBottom: 16 },
  optionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  optionText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
