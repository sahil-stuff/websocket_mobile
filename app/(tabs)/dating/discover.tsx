import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image, Dimensions } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useRouter } from 'expo-router';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useSharedValue, useAnimatedStyle, withSpring, withTiming, runOnJS } from 'react-native-reanimated';
import { fetchDiscoveryFeed, swipeProfile, removeProfileFromFeed, newMatchReceived } from '../../../src/features/dating/datingSlice';
import type { UnknownAction } from 'redux';
import type { DatingProfile } from '../../../src/features/dating/datingSlice';
import { theme } from '../../../src/theme/tokens';
import { ASTRA_APP } from '../../../src/theme/astraAppTokens';
import MatchModal from '../../../src/components/dating/MatchModal';
import { socketClient } from '../../../src/core/socket/socketClient';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';
import { useToast } from '../../../src/context/ToastContext';

function extractTargetUserId(profile: any): string | null {
  if (!profile || typeof profile !== 'object') return null;
  const raw =
    profile.userId ||
    (typeof profile.mainProfile === 'object' ? profile.mainProfile?._id || profile.mainProfile?.id : profile.mainProfile) ||
    (typeof profile.user === 'object' ? profile.user?._id || profile.user?.id : profile.user) ||
    null;
  return raw ? String(raw) : null;
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_WIDTH = SCREEN_WIDTH - 48;
const CARD_HEIGHT = CARD_WIDTH * 1.4;
const SWIPE_THRESHOLD = 100;

interface CardProps {
  profile: DatingProfile;
  isTop: boolean;
  onSwipe: (action: 'like' | 'pass') => void;
}

function SwipeCard({ profile, isTop, onSwipe }: CardProps) {
  const primaryPhoto = profile.photos?.find((p) => p.isPrimary) || profile.photos?.[0];

  const translateX = useSharedValue(0);
  const rotation = useSharedValue(0);
  const opacity = useSharedValue(1);
  const scale = useSharedValue(1);
  const likeOpacity = useSharedValue(0);
  const nopeOpacity = useSharedValue(0);

  const animatedCardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { rotate: `${rotation.value}deg` },
      { scale: scale.value },
    ] as any,
    opacity: opacity.value,
  }));

  const likeStyle = useAnimatedStyle(() => ({ opacity: likeOpacity.value }));
  const nopeStyle = useAnimatedStyle(() => ({ opacity: nopeOpacity.value }));

  const triggerSwipe = (action: 'like' | 'pass') => {
    const direction = action === 'like' ? 1 : -1;
    translateX.value = withTiming(direction * (SCREEN_WIDTH + 100), { duration: 300 });
    rotation.value = withTiming(direction * 30, { duration: 300 });
    opacity.value = withTiming(0, { duration: 200 }, () => {
      runOnJS(onSwipe)(action);
    });
    scale.value = withTiming(0.8, { duration: 200 });
  };

  const panGesture = Gesture.Pan()
    .enabled(isTop)
    .onUpdate((e) => {
      translateX.value = e.translationX;
      rotation.value = e.translationX / 20;
      likeOpacity.value = e.translationX > 40 ? Math.min((e.translationX - 40) / 60, 1) : 0;
      nopeOpacity.value = e.translationX < -40 ? Math.min((-e.translationX - 40) / 60, 1) : 0;
    })
    .onEnd((e) => {
      likeOpacity.value = withTiming(0);
      nopeOpacity.value = withTiming(0);
      if (e.translationX > SWIPE_THRESHOLD) {
        runOnJS(triggerSwipe)('like');
      } else if (e.translationX < -SWIPE_THRESHOLD) {
        runOnJS(triggerSwipe)('pass');
      } else {
        translateX.value = withSpring(0);
        rotation.value = withSpring(0);
        opacity.value = withSpring(1);
      }
    });

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View style={[styles.card, animatedCardStyle]}>
        <Image
          source={{ uri: primaryPhoto?.url || `https://api.dicebear.com/9.x/initials/png?seed=${encodeURIComponent(profile.displayName || 'User')}` }}
          style={styles.cardImage}
          resizeMode="cover"
        />

        <Animated.View style={[styles.swipeIndicator, styles.likeIndicator, likeStyle]}>
          <Text style={styles.likeText}>LIKE</Text>
        </Animated.View>
        <Animated.View style={[styles.swipeIndicator, styles.nopeIndicator, nopeStyle]}>
          <Text style={styles.nopeText}>NOPE</Text>
        </Animated.View>

        <View style={styles.cardContent}>
          <View style={styles.nameAgeRow}>
            <Text style={styles.nameText}>{profile.displayName}, {profile.age}</Text>
            {profile.compatibilityScore ? (
              <View style={styles.matchBadge}>
                <Text style={styles.matchBadgeText}>{profile.compatibilityScore}% Match</Text>
              </View>
            ) : null}
          </View>
          {profile.profession ? <Text style={styles.professionText}>{profile.profession}</Text> : null}
          {profile.bio ? <Text style={styles.bioText} numberOfLines={3}>{profile.bio}</Text> : null}
          {profile.interests && profile.interests.length > 0 && (
            <View style={styles.interestsContainer}>
              {profile.interests.slice(0, 4).map((interest, i) => (
                <View key={i} style={styles.interestTag}>
                  <Text style={styles.interestTagText}>{interest}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

export default function DatingDiscoverScreen() {
  const dispatch = useDispatch();
  const router = useRouter();
  const { showError } = useToast();
  const { discoveryFeed, isLoading, error } = useSelector((state: any) => state.dating);

  const hasFetchedRef = useRef(false);
  const [showMatchModal, setShowMatchModal] = useState(false);
  const [matchedProfile, setMatchedProfile] = useState<DatingProfile | null>(null);
  const [openingChat, setOpeningChat] = useState(false);

  // Fetch once on initial mount (prevents infinite refetch loop when feed is empty)
  useEffect(() => {
    if (!hasFetchedRef.current) {
      hasFetchedRef.current = true;
      dispatch(fetchDiscoveryFeed() as unknown as UnknownAction);
    }
  }, [dispatch]);

  // Bind match events across socket reconnects
  useEffect(() => {
    const handleMatchFound = (matchData: any) => {
      const otherProfile = matchData?.otherProfile || matchData?.datingProfiles?.[0] || matchData;
      if (otherProfile) {
        setMatchedProfile(otherProfile);
        setShowMatchModal(true);
        dispatch(newMatchReceived({ match: matchData }) as unknown as UnknownAction);
      }
    };

    return socketClient.onSocketChange((socket) => {
      if (!socket) return;
      socket.on('dating:match-found', handleMatchFound);
      socket.on('dating:match', handleMatchFound);
      return () => {
        socket.off('dating:match-found', handleMatchFound);
        socket.off('dating:match', handleMatchFound);
      };
    });
  }, [dispatch]);

  // Remove swiped profile from feed without incrementing a separate index (fixes double-skip bug)
  const handleSwipe = (profile: DatingProfile, action: 'like' | 'pass') => {
    dispatch(swipeProfile({ profileId: profile._id, action }) as unknown as UnknownAction);
    dispatch(removeProfileFromFeed(profile._id) as unknown as UnknownAction);
  };

  const visibleProfiles: DatingProfile[] = discoveryFeed.slice(0, 3);
  const currentProfile = visibleProfiles[0];

  const handleOpenMatchChat = async () => {
    if (openingChat || !matchedProfile) return;
    const targetUserId = extractTargetUserId(matchedProfile);
    if (!targetUserId) {
      showError('Could not open chat conversation');
      return;
    }

    const profileAny = matchedProfile as any;
    const primaryPhoto = profileAny?.photos?.find((p: any) => p.isPrimary) || profileAny?.photos?.[0];
    const targetName = profileAny?.displayName || profileAny?.name || 'Match';
    const targetAvatar = (typeof primaryPhoto === 'string' ? primaryPhoto : primaryPhoto?.url) || '';
    const targetHandle = profileAny?.handle || (typeof profileAny?.user === 'object' ? profileAny.user?.handle : undefined);

    setOpeningChat(true);
    try {
      const res = await axiosClient.post(ENDPOINTS.CHAT.INDIVIDUAL, {
        userId: targetUserId,
        ...(targetHandle ? { participantHandle: targetHandle } : {}),
      });
      const chatId =
        res.data?.data?.chat?._id ||
        res.data?.data?.chat?.id ||
        res.data?.chatId ||
        res.data?.data?._id ||
        res.data?._id;

      if (chatId && /^[0-9a-fA-F]{24}$/.test(String(chatId))) {
        setShowMatchModal(false);
        setMatchedProfile(null);
        router.push({
          pathname: `/(tabs)/chats/${chatId}`,
          params: {
            recipientId: targetUserId,
            recipientName: targetName,
            recipientAvatar: targetAvatar,
            ...(targetHandle ? { handle: targetHandle } : {}),
          },
        } as any);
      } else {
        showError('Could not open chat conversation');
      }
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Could not open chat conversation');
    } finally {
      setOpeningChat(false);
    }
  };

  let content: React.ReactNode;
  if (isLoading && discoveryFeed.length === 0) {
    content = (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>Finding matches...</Text>
      </View>
    );
  } else if (error && discoveryFeed.length === 0) {
    content = (
      <View style={styles.errorContainer}>
        <Text style={styles.errorText}>{error}</Text>
        <TouchableOpacity
          onPress={() => dispatch(fetchDiscoveryFeed() as unknown as UnknownAction)}
          style={styles.retryBtn}
        >
          <Text style={styles.retryBtnText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  } else if (visibleProfiles.length === 0) {
    content = (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyTitle}>You're all caught up!</Text>
        <Text style={styles.emptySubtitle}>Check back later for new matches</Text>
        <TouchableOpacity
          onPress={() => dispatch(fetchDiscoveryFeed() as unknown as UnknownAction)}
          style={[styles.retryBtn, { marginTop: 18 }]}
        >
          <Text style={styles.retryBtnText}>Refresh Feed</Text>
        </TouchableOpacity>
      </View>
    );
  } else {
    content = (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.push('/(tabs)/dating/preferences' as any)}>
            <Text style={styles.filterText}>Filters</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Discover</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/dating/matches' as any)}>
            <Text style={styles.matchesText}>Matches</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.cardStack}>
          {[...visibleProfiles].reverse().map((profile, reversedIdx) => {
            const isTop = reversedIdx === visibleProfiles.length - 1;
            return (
              <View
                key={profile._id}
                style={[
                  styles.cardSlot,
                  !isTop && { transform: [{ scale: 0.95 - (visibleProfiles.length - 1 - reversedIdx) * 0.03 }] },
                ]}
              >
                <SwipeCard
                  profile={profile}
                  isTop={isTop}
                  onSwipe={(action) => handleSwipe(profile, action)}
                />
              </View>
            );
          })}
        </View>

        <View style={styles.actionBar}>
          <TouchableOpacity
            onPress={() => handleSwipe(currentProfile, 'pass')}
            style={styles.actionBtn}
            activeOpacity={0.8}
          >
            <Text style={styles.nopeBtnText}>NOPE</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => handleSwipe(currentProfile, 'like')}
            style={[styles.actionBtn, styles.likeBtn]}
            activeOpacity={0.8}
          >
            <Text style={styles.likeBtnText}>LIKE</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {content}
      {showMatchModal && matchedProfile && (
        <MatchModal
          profile={matchedProfile}
          onClose={() => {
            setShowMatchModal(false);
            setMatchedProfile(null);
          }}
          onMessage={handleOpenMatchChat}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: ASTRA_APP.canvas },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 14, paddingBottom: 10, backgroundColor: ASTRA_APP.surface, borderBottomWidth: 1, borderBottomColor: ASTRA_APP.border },
  filterText: { color: ASTRA_APP.brandText, fontSize: 14, fontWeight: '600' },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: ASTRA_APP.textPrimary, fontFamily: theme.typography.fontFamily.display },
  matchesText: { color: ASTRA_APP.brandText, fontSize: 14, fontWeight: '600' },
  cardStack: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, marginTop: 16 },
  cardSlot: { position: 'absolute', width: CARD_WIDTH },
  card: { width: CARD_WIDTH, height: CARD_HEIGHT, borderRadius: 24, overflow: 'hidden', backgroundColor: ASTRA_APP.surfaceSolid, borderWidth: 1, borderColor: ASTRA_APP.border, shadowColor: '#000', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.4, shadowRadius: 24, elevation: 12 },
  cardImage: { position: 'absolute', width: '100%', height: '100%' },
  cardContent: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 20, backgroundColor: 'rgba(9, 8, 15, 0.78)', borderTopWidth: 1, borderTopColor: ASTRA_APP.borderSubtle },
  nameAgeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 4 },
  nameText: { fontSize: 26, fontWeight: 'bold', color: ASTRA_APP.textPrimary, fontFamily: theme.typography.fontFamily.display },
  matchBadge: { backgroundColor: ASTRA_APP.violet, paddingHorizontal: 10, paddingVertical: 4, borderRadius: ASTRA_APP.radiusPill, borderWidth: 1, borderColor: ASTRA_APP.borderStrong },
  matchBadgeText: { color: ASTRA_APP.textOnBrand, fontSize: 11, fontWeight: 'bold' },
  professionText: { fontSize: 14, color: ASTRA_APP.textSecondary, marginBottom: 4 },
  bioText: { fontSize: 14, color: ASTRA_APP.textMuted, marginBottom: 12, lineHeight: 20 },
  interestsContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  interestTag: { backgroundColor: ASTRA_APP.surfaceRaised, paddingHorizontal: 12, paddingVertical: 6, borderRadius: ASTRA_APP.radiusPill, borderWidth: 1, borderColor: ASTRA_APP.border },
  interestTagText: { fontSize: 12, color: ASTRA_APP.textPrimary, fontWeight: '500' },
  swipeIndicator: { position: 'absolute', top: 32, paddingHorizontal: 20, paddingVertical: 8, borderWidth: 3, borderRadius: ASTRA_APP.radiusSm },
  likeIndicator: { left: 24, borderColor: ASTRA_APP.emerald, transform: [{ rotate: '-20deg' }] },
  nopeIndicator: { right: 24, borderColor: ASTRA_APP.rose, transform: [{ rotate: '20deg' }] },
  likeText: { color: ASTRA_APP.emerald, fontSize: 24, fontWeight: 'bold' },
  nopeText: { color: ASTRA_APP.rose, fontSize: 24, fontWeight: 'bold' },
  actionBar: { flexDirection: 'row', justifyContent: 'center', gap: 28, paddingTop: 12, paddingBottom: 36, paddingHorizontal: 20 },
  actionBtn: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: ASTRA_APP.surfaceRaised, borderWidth: 1, borderColor: ASTRA_APP.borderStrong, shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.35, shadowRadius: 16, elevation: 8 },
  likeBtn: { backgroundColor: ASTRA_APP.rose, borderColor: ASTRA_APP.rose },
  nopeBtnText: { color: ASTRA_APP.roseText, fontSize: 13, fontWeight: 'bold', letterSpacing: 0.5 },
  likeBtnText: { color: ASTRA_APP.textOnBrand, fontSize: 13, fontWeight: 'bold', letterSpacing: 0.5 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: ASTRA_APP.canvas },
  loadingText: { color: ASTRA_APP.textMuted, fontSize: 16 },
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, backgroundColor: ASTRA_APP.canvas },
  errorText: { color: ASTRA_APP.danger, fontSize: 16, textAlign: 'center', marginBottom: 16 },
  retryBtn: { backgroundColor: ASTRA_APP.brand, paddingHorizontal: 24, paddingVertical: 12, borderRadius: ASTRA_APP.radiusCard },
  retryBtnText: { color: ASTRA_APP.textOnBrand, fontSize: 14, fontWeight: 'bold' },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, backgroundColor: ASTRA_APP.canvas },
  emptyTitle: { fontSize: 24, fontWeight: 'bold', color: ASTRA_APP.textPrimary, marginBottom: 8 },
  emptySubtitle: { fontSize: 14, color: ASTRA_APP.textMuted, textAlign: 'center' },
});