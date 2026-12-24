import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, FlatList, Image } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useRouter } from 'expo-router';
import { fetchMatches } from '../../../src/features/dating/datingSlice';
import type { UnknownAction } from 'redux';
import { theme } from '../../../src/theme/tokens';
import { ASTRA_APP } from '../../../src/theme/astraAppTokens';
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

interface Match {
  _id: string;
  datingProfiles?: any[];
  otherProfile?: any;
  matchedUser?: any;
  matchedAt: string;
  compatibilityScore?: number;
}

export function resolveOtherMatchProfile(match: Match | null | undefined, currentUserId?: string | null): any | null {
  if (!match || typeof match !== 'object') return null;
  if (match.otherProfile) return match.otherProfile;
  if (match.matchedUser) return match.matchedUser;

  const list = Array.isArray(match.datingProfiles) ? match.datingProfiles : [];
  if (list.length === 0) return null;
  if (!currentUserId) return list[0];

  const myId = String(currentUserId);
  const other = list.find((p: any) => {
    const ownerId =
      typeof p?.user === 'object' ? p.user?._id || p.user?.id : p?.user || p?.userId || p?._id;
    return ownerId && String(ownerId) !== myId;
  });

  return other || list[0];
}

export default function DatingMatchesScreen() {
  const dispatch = useDispatch();
  const router = useRouter();
  const { showError } = useToast();
  const { matches, isLoading } = useSelector((state: any) => state.dating);
  const currentUser = useSelector((state: any) => state.auth?.user);
  const currentUserId = currentUser?._id || currentUser?.id || null;
  const [openingMatchId, setOpeningMatchId] = useState<string | null>(null);

  useEffect(() => {
    dispatch(fetchMatches() as unknown as UnknownAction);
  }, [dispatch]);

  const handleOpenMatchChat = async (item: Match, otherProfile: any, photoUri?: string) => {
    if (openingMatchId) return;
    const targetUserId = extractTargetUserId(otherProfile);
    if (!targetUserId) {
      showError('Could not open chat conversation');
      return;
    }

    const targetName = otherProfile?.displayName || otherProfile?.name || 'Match';
    const targetAvatar = photoUri || '';
    const targetHandle = otherProfile?.handle || (typeof otherProfile?.user === 'object' ? otherProfile.user?.handle : undefined);

    setOpeningMatchId(item._id);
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
      setOpeningMatchId(null);
    }
  };

  const renderMatch = ({ item }: { item: Match }) => {
    const otherProfile = resolveOtherMatchProfile(item, currentUserId);
    const primaryPhoto = otherProfile?.photos?.find((p: any) => p.isPrimary) || otherProfile?.photos?.[0];
    const photoUri = typeof primaryPhoto === 'string' ? primaryPhoto : primaryPhoto?.url;

    return (
      <TouchableOpacity
        onPress={() => handleOpenMatchChat(item, otherProfile, photoUri)}
        disabled={openingMatchId === item._id}
        style={styles.matchCard}
        activeOpacity={0.8}
      >
        <Image
          source={{ uri: photoUri || `https://api.dicebear.com/9.x/initials/png?seed=${encodeURIComponent(otherProfile?.displayName || 'Match')}` }}
          style={styles.avatar}
          resizeMode="cover"
        />
        <View style={styles.info}>
          <Text style={styles.nameText}>
            {otherProfile?.displayName || 'Match'}
            {otherProfile?.age ? `, ${otherProfile.age}` : ''}
          </Text>
          <Text style={styles.timeText}>Matched {formatTime(item.matchedAt)}</Text>
        </View>
        <Text style={styles.arrow}>›</Text>
      </TouchableOpacity>
    );
  };

  if (isLoading && matches.length === 0) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>Loading matches...</Text>
      </View>
    );
  }

  if (matches.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyTitle}>No matches yet</Text>
        <Text style={styles.emptySubtitle}>Start swiping to find your match!</Text>
        <TouchableOpacity
          onPress={() => router.push('/(tabs)/dating/discover')}
          style={styles.discoverBtn}
        >
          <Text style={styles.discoverBtnText}>Go to Discover</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Matches</Text>
        <Text style={styles.countText}>{matches.length} matches</Text>
      </View>
      <FlatList
        data={matches}
        renderItem={renderMatch}
        keyExtractor={(item, i) => String(item._id || i)}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
      />
    </View>
  );
}

function formatTime(dateString?: string): string {
  if (!dateString) return 'recently';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return 'recently';
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: ASTRA_APP.canvas },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 10,
    backgroundColor: ASTRA_APP.surface,
    borderBottomWidth: 1,
    borderBottomColor: ASTRA_APP.border,
  },
  headerTitle: { fontSize: 24, fontWeight: 'bold', color: ASTRA_APP.textPrimary, fontFamily: theme.typography.fontFamily.display },
  countText: { fontSize: 14, color: ASTRA_APP.textMuted },
  listContent: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 40 },
  separator: { height: 10, backgroundColor: 'transparent' },
  matchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: ASTRA_APP.surfaceSolid,
    borderWidth: 1,
    borderColor: ASTRA_APP.border,
    borderRadius: ASTRA_APP.radiusCard,
  },
  avatar: { width: 56, height: 56, borderRadius: 28, borderWidth: 2, borderColor: ASTRA_APP.violet },
  info: { flex: 1, gap: 2 },
  nameText: { fontSize: 16, fontWeight: '600', color: ASTRA_APP.textPrimary },
  timeText: { fontSize: 12, color: ASTRA_APP.textMuted },
  arrow: { fontSize: 22, color: ASTRA_APP.brandText },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: ASTRA_APP.canvas },
  loadingText: { color: ASTRA_APP.textMuted, fontSize: 16 },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32, backgroundColor: ASTRA_APP.canvas },
  emptyTitle: { fontSize: 24, fontWeight: 'bold', color: ASTRA_APP.textPrimary, marginBottom: 8, textAlign: 'center' },
  emptySubtitle: { fontSize: 14, color: ASTRA_APP.textMuted, textAlign: 'center', marginBottom: 24 },
  discoverBtn: { backgroundColor: ASTRA_APP.brand, paddingHorizontal: 32, paddingVertical: 14, borderRadius: ASTRA_APP.radiusCard },
  discoverBtnText: { color: ASTRA_APP.textOnBrand, fontSize: 16, fontWeight: 'bold' },
});