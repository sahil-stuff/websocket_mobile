import React, { useMemo, useState } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, ImageStyle, ViewStyle, TextStyle } from 'react-native';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { FeedVideoPlayer } from './FeedVideoPlayer';
import { getMediaUrl } from '../../utils/mediaUtils';
import { LightboxMediaItem, MediaLightboxModal } from '../ui/MediaLightboxModal';

interface PostCardProps {
  post: any;
  authUser: any;
  activeVisiblePostId: string | null;
  onPressLightbox: (media: LightboxMediaItem) => void;
  onPressOptions: (post: any) => void;
  onPressComments: (post: any) => void;
  onPressLike: (postId: string) => void;
  onPressAvatar: (avatarPath: string) => void;
  onPressProfile: (userId: string) => void;
  colors: any;
  isVideoActive: (postId: string) => boolean;
}

const styles = StyleSheet.create({
  postCard: {
    borderRadius: 16,
    padding: 12,
    gap: 8,
  } as ViewStyle,
  postHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  } as ViewStyle,
  userListLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  } as ViewStyle,
  smallAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
  } as ViewStyle,
  smallAvatarText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 12,
  } as TextStyle,
  userListName: {
    fontSize: 14,
    fontWeight: '600',
  } as TextStyle,
  postTime: {
    fontSize: 12,
  } as TextStyle,
  postBody: {
    fontSize: 14,
    lineHeight: 20,
  } as TextStyle,
  mediaContainer: {
    marginTop: 8,
    borderRadius: 12,
    overflow: 'hidden',
    gap: 8,
  } as ViewStyle,
  mediaImage: {
    width: '100%',
    height: 240,
    borderRadius: 12,
    resizeMode: 'cover',
  } as ImageStyle,
  mediaUnavailableCard: {
    width: '100%',
    height: 160,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  } as ViewStyle,
  mediaUnavailableText: {
    fontSize: 13,
    fontWeight: '500',
  } as TextStyle,
  postActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 8,
    gap: 16,
  } as ViewStyle,
  postActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  } as ViewStyle,
  postActionText: {
    fontSize: 13,
    fontWeight: '500',
  } as TextStyle,
});

const PostCard = React.memo(function PostCard({
  post,
  authUser,
  activeVisiblePostId,
  onPressLightbox,
  onPressOptions,
  onPressComments,
  onPressLike,
  onPressAvatar,
  onPressProfile,
  colors,
  isVideoActive,
}: PostCardProps) {
  const postId = post.id || post._id;
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Memoize media list to avoid recomputing on every render
  const mediaList = useMemo(() => {
    if (post.media && post.media.length > 0) return post.media;
    if (post.attachments && post.attachments.length > 0) return post.attachments;
    if (post.images && post.images.length > 0) return post.images;
    if (post.mediaUrl) {
      const type = post.mediaType || (post.mediaUrl.match(/\.(mp4|mov|webm|avi)$/i) ? 'video' : 'image');
      return [{ url: post.mediaUrl, type }];
    }
    if (post.image) return [{ url: post.image, type: 'image' }];
    return [];
  }, [post.media, post.attachments, post.images, post.mediaUrl, post.mediaType, post.image]);

  // Memoize like/comment state
  const liked = useMemo(() => {
    if (typeof post?.isLiked === 'boolean') return post.isLiked;
    if (typeof post?.liked === 'boolean') return post.liked;
    return Array.isArray(post?.likes) && authUser?._id
      ? post.likes.some((id: any) => id === authUser._id || id?._id === authUser._id || String(id) === String(authUser._id))
      : false;
  }, [post.isLiked, post.liked, post.likes, authUser?._id]);

  const likeCount = useMemo(() => {
    if (typeof post?.likesCount === 'number') return post.likesCount;
    if (typeof post?.likeCount === 'number') return post.likeCount;
    if (Array.isArray(post?.likes)) return post.likes.length;
    if (typeof post?.likes === 'number') return post.likes;
    return 0;
  }, [post.likesCount, post.likeCount, post.likes]);

  const commentsCount = useMemo(() => {
    if (typeof post?.commentsCount === 'number') return post.commentsCount;
    if (typeof post?.commentCount === 'number') return post.commentCount;
    if (Array.isArray(post?.comments)) return post.comments.length;
    if (typeof post?.comments === 'number') return post.comments;
    return 0;
  }, [post.commentsCount, post.commentCount, post.comments]);

  // Render media items
  const renderMedia = () => {
    if (mediaList.length === 0) return null;

    return (
      <View style={styles.mediaContainer}>
        {mediaList.map((mItem: any, idx: number) => {
          const rawUrl = typeof mItem === 'string' ? mItem : (mItem.url || mItem.filePath || mItem.path || '');
          const mediaSrc = getMediaUrl(rawUrl);
          const isVideo = mItem.type === 'video' || (typeof rawUrl === 'string' && rawUrl.match(/\.(mp4|mov|webm|avi|mkv)$/i));

          if (isVideo) {
            return (
              <FeedVideoPlayer
                key={idx}
                uri={mediaSrc}
                isActive={isVideoActive(postId)}
                onPress={() => onPressLightbox({
                  url: mediaSrc,
                  type: 'video',
                  authorName: post.author?.name || 'Video Post',
                  caption: post.content,
                })}
              />
            );
          } else {
            const imageKey = `${idx}:${mediaSrc || 'empty'}`;
            const isFailed = !mediaSrc || Boolean(failedImages[imageKey]);

            if (isFailed) {
              return (
                <View
                  key={idx}
                  style={[
                    styles.mediaUnavailableCard,
                    {
                      backgroundColor: colors.inputBg || 'rgba(255,255,255,0.04)',
                      borderColor: colors.cardBorder || 'rgba(255,255,255,0.08)',
                    },
                  ]}
                >
                  <Feather name="image" size={28} color={colors.textMuted || '#94a3b8'} />
                  <Text style={[styles.mediaUnavailableText, { color: colors.textMuted || '#94a3b8' }]}>
                    Media unavailable
                  </Text>
                </View>
              );
            }

            return (
              <TouchableOpacity
                key={idx}
                activeOpacity={0.9}
                onPress={() => onPressLightbox({
                  url: mediaSrc,
                  type: 'image',
                  authorName: post.author?.name || 'Photo Post',
                  caption: post.content,
                })}
              >
                <Image
                  source={{ uri: mediaSrc }}
                  style={styles.mediaImage}
                  onError={() => {
                    setFailedImages((prev) => (prev[imageKey] ? prev : { ...prev, [imageKey]: true }));
                  }}
                />
              </TouchableOpacity>
            );
          }
        })}
      </View>
    );
  };

  const avatarPath = post.author?.avatar?.url || post.author?.avatar;
  const authorName = post.author?.name || post.author?.displayName || post.author?.username || 
    (post.author?.handle ? `@${post.author.handle.replace(/^@+/, '')}` : 'User');

  return (
    <View style={[styles.postCard, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
      <View style={styles.postHead}>
        <View style={styles.userListLeft}>
          <TouchableOpacity onPress={() => avatarPath && onPressAvatar(avatarPath)}>
            <View style={[styles.smallAvatar, { backgroundColor: '#3b82f6', overflow: 'hidden' }]}>
              {post.author?.avatar ? (
                <Image source={{ uri: getMediaUrl(avatarPath) }} style={{ width: '100%', height: '100%' }} />
              ) : (
                <Text style={styles.smallAvatarText}>{authorName ? authorName.charAt(0).toUpperCase() : 'U'}</Text>
              )}
            </View>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => onPressProfile(post.author?._id || post.author?.id)}>
            <Text style={[styles.userListName, { color: colors.textPrimary }]}>{authorName}</Text>
            <Text style={[styles.postTime, { color: colors.textMuted }]}>
              {post.createdAt ? new Date(post.createdAt).toLocaleDateString() : ''}
            </Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity
          onPress={() => onPressOptions(post)}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          activeOpacity={0.7}
        >
          <Feather name="more-horizontal" size={18} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
      {post.content ? <Text style={[styles.postBody, { color: colors.textSecondary }]}>{post.content}</Text> : null}
      {renderMedia()}
      <View style={styles.postActions}>
        <TouchableOpacity style={styles.postActionBtn} onPress={() => onPressLike(postId)}>
          <Feather name="heart" size={14} color={liked ? '#ef4444' : colors.textMuted} />
          <Text style={[styles.postActionText, { color: colors.textSecondary }, liked && { color: '#ef4444' }]}>{likeCount}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.postActionBtn} onPress={() => onPressComments(post)}>
          <Feather name="message-circle" size={14} color={colors.textMuted} />
          <Text style={[styles.postActionText, { color: colors.textSecondary }]}>{commentsCount}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.postActionBtn}>
          <Feather name="share-2" size={14} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
    </View>
  );
});

export { PostCard };
