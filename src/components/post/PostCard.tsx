import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  FlatList,
  useWindowDimensions,
  ImageStyle,
  ViewStyle,
  TextStyle,
} from 'react-native';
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
  seeMoreText: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  } as TextStyle,
  mediaContainer: {
    marginTop: 8,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
  } as ViewStyle,
  mediaImage: {
    width: '100%',
    maxHeight: 440,
    borderRadius: 12,
    resizeMode: 'cover',
  } as ImageStyle,
  carouselCounter: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(9, 8, 15, 0.72)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
  } as ViewStyle,
  carouselCounterText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  } as TextStyle,
  carouselDots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 5,
    marginTop: 8,
  } as ViewStyle,
  carouselDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(148, 163, 184, 0.45)',
  } as ViewStyle,
  carouselDotActive: {
    width: 14,
    backgroundColor: '#3b82f6',
  } as ViewStyle,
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
  const { width: windowWidth } = useWindowDimensions();
  const cardMediaWidth = Math.max(240, windowWidth - 56);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [aspectRatios, setAspectRatios] = useState<Record<string, number>>({});
  const [activeSlide, setActiveSlide] = useState(0);
  const [textExpanded, setTextExpanded] = useState(false);
  const [canExpandText, setCanExpandText] = useState(false);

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

  // Resolve image aspect ratios (clamped between 0.8 portrait and 1.91 landscape)
  useEffect(() => {
    let active = true;
    mediaList.forEach((mItem: any, idx: number) => {
      const rawUrl = typeof mItem === 'string' ? mItem : (mItem.url || mItem.filePath || mItem.path || '');
      const mediaSrc = getMediaUrl(rawUrl);
      const isVideo = mItem.type === 'video' || (typeof rawUrl === 'string' && rawUrl.match(/\.(mp4|mov|webm|avi|mkv)$/i));
      if (!mediaSrc || isVideo) return;

      const key = `${idx}:${mediaSrc}`;
      if (aspectRatios[key]) return;

      if (typeof mItem?.width === 'number' && typeof mItem?.height === 'number' && mItem.height > 0) {
        const ratio = Math.min(1.91, Math.max(0.8, mItem.width / mItem.height));
        setAspectRatios((prev) => (prev[key] ? prev : { ...prev, [key]: ratio }));
        return;
      }

      Image.getSize(
        mediaSrc,
        (w, h) => {
          if (!active || !h) return;
          const ratio = Math.min(1.91, Math.max(0.8, w / h));
          setAspectRatios((prev) => (prev[key] ? prev : { ...prev, [key]: ratio }));
        },
        () => {}
      );
    });
    return () => {
      active = false;
    };
  }, [mediaList]);

  const renderSingleMediaItem = (mItem: any, idx: number, itemWidth?: number) => {
    const rawUrl = typeof mItem === 'string' ? mItem : (mItem.url || mItem.filePath || mItem.path || '');
    const mediaSrc = getMediaUrl(rawUrl);
    const isVideo = mItem.type === 'video' || (typeof rawUrl === 'string' && rawUrl.match(/\.(mp4|mov|webm|avi|mkv)$/i));
    const itemRatio =
      typeof mItem?.width === 'number' && typeof mItem?.height === 'number' && mItem.height > 0
        ? Math.min(1.91, Math.max(0.8, mItem.width / mItem.height))
        : undefined;

    if (isVideo) {
      return (
        <View key={idx} style={itemWidth ? { width: itemWidth } : undefined}>
          <FeedVideoPlayer
            uri={mediaSrc}
            isActive={isVideoActive(postId) && (mediaList.length === 1 || activeSlide === idx)}
            aspectRatio={itemRatio}
            onPress={() => onPressLightbox({
              url: mediaSrc,
              type: 'video',
              authorName: post.author?.name || 'Video Post',
              caption: post.content,
            })}
          />
        </View>
      );
    }

    const imageKey = `${idx}:${mediaSrc || 'empty'}`;
    const isFailed = !mediaSrc || Boolean(failedImages[imageKey]);
    const resolvedRatio = aspectRatios[imageKey] || itemRatio || 4 / 3;

    if (isFailed) {
      return (
        <View
          key={idx}
          style={[
            styles.mediaUnavailableCard,
            itemWidth ? { width: itemWidth } : undefined,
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
        style={itemWidth ? { width: itemWidth } : undefined}
        onPress={() => onPressLightbox({
          url: mediaSrc,
          type: 'image',
          authorName: post.author?.name || 'Photo Post',
          caption: post.content,
        })}
      >
        <Image
          source={{ uri: mediaSrc }}
          style={[styles.mediaImage, { aspectRatio: mediaList.length > 1 ? 1 : resolvedRatio }]}
          onError={() => {
            setFailedImages((prev) => (prev[imageKey] ? prev : { ...prev, [imageKey]: true }));
          }}
        />
      </TouchableOpacity>
    );
  };

  // Render media items (single adaptive media or horizontal paging carousel)
  const renderMedia = () => {
    if (mediaList.length === 0) return null;

    if (mediaList.length === 1) {
      return <View style={styles.mediaContainer}>{renderSingleMediaItem(mediaList[0], 0)}</View>;
    }

    return (
      <View>
        <View style={styles.mediaContainer}>
          <FlatList
            data={mediaList}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            snapToInterval={cardMediaWidth}
            decelerationRate="fast"
            keyExtractor={(_, idx) => `${postId}-m-${idx}`}
            renderItem={({ item, index }) => renderSingleMediaItem(item, index, cardMediaWidth)}
            onMomentumScrollEnd={(e) => {
              const offset = e.nativeEvent.contentOffset.x;
              const nextIdx = Math.round(offset / cardMediaWidth);
              setActiveSlide(Math.max(0, Math.min(mediaList.length - 1, nextIdx)));
            }}
          />
          <View style={styles.carouselCounter}>
            <Text style={styles.carouselCounterText}>
              {activeSlide + 1}/{mediaList.length}
            </Text>
          </View>
        </View>
        <View style={styles.carouselDots}>
          {mediaList.map((_: any, idx: number) => (
            <View
              key={idx}
              style={[styles.carouselDot, idx === activeSlide && styles.carouselDotActive]}
            />
          ))}
        </View>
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
      {post.content ? (
        <View>
          <Text
            style={[styles.postBody, { color: colors.textSecondary }]}
            numberOfLines={textExpanded ? undefined : 4}
            onTextLayout={(e) => {
              if (!textExpanded && e.nativeEvent.lines.length > 4 && !canExpandText) {
                setCanExpandText(true);
              }
            }}
          >
            {post.content}
          </Text>
          {(canExpandText || post.content.length > 180) && (
            <TouchableOpacity onPress={() => setTextExpanded((v) => !v)} activeOpacity={0.7}>
              <Text style={[styles.seeMoreText, { color: '#3b82f6' }]}>
                {textExpanded ? 'Show less' : 'See more'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      ) : null}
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
