import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Modal,
  StyleSheet,
  SafeAreaView,
  Platform,
  StatusBar,
  Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSelector } from 'react-redux';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';
import { useTheme } from '../../hooks/useTheme';
import { getMediaUrl } from '../../utils/mediaUtils';

interface GlobalSearchModalProps {
  visible: boolean;
  onClose: () => void;
}

export default function GlobalSearchModal({ visible, onClose }: GlobalSearchModalProps) {
  const router = useRouter();
  const { colors } = useTheme();
  const authUser = useSelector((state: any) => state.auth.user);

  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const inputRef = useRef<TextInput>(null);
  const debounceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastCompletedRequestIdRef = useRef<number>(0);

  const [isFocused, setIsFocused] = useState(false);

  // Focus input and reset search when modal opens
  useEffect(() => {
    if (visible) {
      setQuery('');
      setUsers([]);
      setLoading(false);
      setIsFocused(false);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 150);
    } else {
      setIsFocused(false);
      cleanupPendingSearch();
    }
  }, [visible]);

  // Clean up timer and pending HTTP request
  const cleanupPendingSearch = () => {
    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
      debounceTimeoutRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupPendingSearch();
    };
  }, []);

  // Handle search query updates
  useEffect(() => {
    const trimmedQuery = query.trim();

    if (trimmedQuery.length >= 2) {
      performSearch(trimmedQuery);
    } else {
      cleanupPendingSearch();
      setUsers([]);
      setLoading(false);
    }
  }, [query]);

  const performSearch = (searchQuery: string) => {
    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
    }

    debounceTimeoutRef.current = setTimeout(async () => {
      setLoading(true);

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      abortControllerRef.current = new AbortController();
      const currentRequestId = Date.now();

      try {
        const response = await axiosClient.get(
          `${ENDPOINTS.USERS.SEARCH}?q=${encodeURIComponent(searchQuery)}`,
          { signal: abortControllerRef.current.signal }
        );

        // Stale-response protection
        if (currentRequestId > lastCompletedRequestIdRef.current) {
          lastCompletedRequestIdRef.current = currentRequestId;
          const returnedUsers = response.data?.data?.users || response.data?.users || [];
          setUsers(Array.isArray(returnedUsers) ? returnedUsers : []);
        }
      } catch (error: any) {
        if (error.name !== 'CanceledError' && error.name !== 'AbortError') {
          console.error('[MobileSearch] Search failed:', error);
        }
      } finally {
        if (currentRequestId >= lastCompletedRequestIdRef.current) {
          setLoading(false);
        }
      }
    }, 300);
  };

  const handleUserTap = (selectedUser: any) => {
    if (!selectedUser) return;

    let targetHandle = selectedUser.handle || selectedUser._id || selectedUser.id;
    if (!targetHandle) return;

    if (typeof targetHandle === 'string' && targetHandle.startsWith('@')) {
      targetHandle = targetHandle.slice(1);
    }

    // Check for double leading '@' or invalid handle format
    if (typeof targetHandle === 'string' && targetHandle.startsWith('@')) {
      return; // Reject invalid multiple leading '@'
    }

    // Close modal cleanly first
    cleanupPendingSearch();
    onClose();

    // Determine target route
    const isSelf =
      (authUser?.handle && targetHandle === authUser.handle) ||
      (authUser?._id && targetHandle === String(authUser._id)) ||
      targetHandle === 'me';

    const routeTarget = isSelf ? 'me' : targetHandle;

    // Navigate cleanly using existing Expo Router profile path
    router.push(`/(tabs)/profile/${routeTarget}` as any);
  };

  const initials = (nameStr: string) => {
    if (!nameStr) return '?';
    const parts = nameStr.trim().split(' ');
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return nameStr.slice(0, 2).toUpperCase();
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent={false}
      onRequestClose={onClose}
    >
      <SafeAreaView style={[styles.container, { backgroundColor: colors.modalBg }]}>
        <StatusBar
          barStyle={colors.textPrimary === '#ffffff' ? 'light-content' : 'dark-content'}
        />

        {/* Header with Search Input */}
        <View style={[styles.header, { backgroundColor: colors.headerBg, borderColor: colors.headerBorder }]}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Feather name="arrow-left" size={22} color={colors.textPrimary} />
          </TouchableOpacity>

          <View style={[styles.searchInputWrap, { backgroundColor: colors.inputBg, borderColor: isFocused ? colors.accent : colors.inputBorder }]}>
            <MaterialIcons name="search" size={20} color={isFocused ? colors.accent : colors.textMuted} />
            <TextInput
              ref={inputRef}
              value={query}
              onChangeText={setQuery}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
              placeholder="Search users..."
              placeholderTextColor={colors.textMuted}
              style={[styles.searchInput, { color: colors.textPrimary }]}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
            />
            {query.length > 0 && (
              <TouchableOpacity onPress={() => setQuery('')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <MaterialIcons name="close" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Search State / Content */}
        <View style={styles.content}>
          {query.trim().length > 0 && query.trim().length < 2 && (
            <View style={styles.centerBox}>
              <MaterialIcons name="touch-app" size={36} color={colors.textMuted} />
              <Text style={[styles.hintText, { color: colors.textMuted }]}>
                Type at least 2 characters to search
              </Text>
            </View>
          )}

          {query.trim().length >= 2 && loading && (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={colors.accent || '#3b82f6'} />
              <Text style={[styles.loadingText, { color: colors.textMuted }]}>
                Searching users...
              </Text>
            </View>
          )}

          {query.trim().length >= 2 && !loading && users.length === 0 && (
            <View style={styles.centerBox}>
              <MaterialIcons name="search-off" size={48} color={colors.textMuted} />
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                No users found for "{query}"
              </Text>
            </View>
          )}

          {query.trim().length >= 2 && !loading && users.length > 0 && (
            <ScrollView contentContainerStyle={styles.listContainer} keyboardShouldPersistTaps="handled">
              <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>USERS</Text>

              {users.map((item) => (
                <TouchableOpacity
                  key={item._id || item.id}
                  onPress={() => handleUserTap(item)}
                  activeOpacity={0.7}
                  style={[styles.userRow, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}
                >
                  {/* User Avatar */}
                  <View style={styles.avatarWrap}>
                    {item.avatar ? (
                      <Image
                        source={{ uri: getMediaUrl(item.avatar.url || item.avatar) }}
                        style={styles.avatarImg}
                      />
                    ) : (
                      <View style={[styles.avatarFallback, { backgroundColor: colors.inputBg }]}>
                        <Text style={[styles.avatarText, { color: colors.textPrimary }]}>
                          {initials(item.name || item.handle || 'U')}
                        </Text>
                      </View>
                    )}
                    {item.isOnline && (
                      <View style={[styles.onlineDot, { borderColor: colors.cardBg }]} />
                    )}
                  </View>

                  {/* User Info */}
                  <View style={styles.userInfo}>
                    <Text style={[styles.userName, { color: colors.textPrimary }]} numberOfLines={1}>
                      {item.name || item.handle}
                    </Text>
                    {item.handle && (
                      <Text style={[styles.userHandle, { color: colors.textMuted }]} numberOfLines={1}>
                        @{item.handle.startsWith('@') ? item.handle.slice(1) : item.handle}
                      </Text>
                    )}
                  </View>

                  <Feather name="chevron-right" size={18} color={colors.textMuted} />
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  backBtn: {
    padding: 4,
  },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 14,
    borderWidth: 1,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  content: {
    flex: 1,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 12,
  },
  hintText: {
    fontSize: 14,
    textAlign: 'center',
  },
  loadingText: {
    fontSize: 14,
    marginTop: 8,
  },
  emptyText: {
    fontSize: 15,
    textAlign: 'center',
  },
  listContainer: {
    padding: 16,
    gap: 10,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
    letterSpacing: 0.8,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    gap: 12,
  },
  avatarWrap: {
    position: 'relative',
    width: 44,
    height: 44,
  },
  avatarImg: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  avatarFallback: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  onlineDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#22c55e',
    borderWidth: 2,
  },
  userInfo: {
    flex: 1,
  },
  userName: {
    fontSize: 15,
    fontWeight: '600',
  },
  userHandle: {
    fontSize: 13,
    marginTop: 2,
  },
});

