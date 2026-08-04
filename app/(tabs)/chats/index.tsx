import React, { useState, useEffect } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, TextInput,
  ActivityIndicator, StyleSheet, Platform, StatusBar
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSelector, useDispatch } from 'react-redux';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { fetchConversations } from '../../../src/features/chat/chatSlice';

const FILTERS = ['All Messages', 'Unread', 'Groups', 'Direct'];

export default function ChatListScreen() {
  const router = useRouter();
  const dispatch = useDispatch<any>();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('All Messages');

  const { conversations, isLoading, error } = useSelector((state: any) => state.chat);

  useEffect(() => {
    dispatch(fetchConversations());
  }, [dispatch]);

  const filtered = (conversations || []).filter((c: any) => {
    const otherUser = c.participants?.[0] || {};
    const name = (c.name || otherUser.name || '').toLowerCase();
    const matchSearch = name.includes(searchQuery.toLowerCase());
    const isGroup = c.isGroup || c.type === 'group';
    if (activeFilter === 'Groups') return matchSearch && isGroup;
    if (activeFilter === 'Direct') return matchSearch && !isGroup;
    if (activeFilter === 'Unread') return matchSearch && (c.unreadCount > 0);
    return matchSearch;
  });

  const getAvatarColors = (index: number) => {
    const colors = [
      ['#1d4ed8', '#4338ca'], ['#7c3aed', '#db2777'],
      ['#e11d48', '#f97316'], ['#0891b2', '#0d9488'],
    ];
    return colors[index % colors.length];
  };

  const getName = (item: any) => {
    if (item.isGroup || item.type === 'group') return item.name || 'Group Chat';
    return item.participants?.[0]?.name || 'Unknown User';
  };

  const getInitials = (name: string) => name ? name.substring(0, 2).toUpperCase() : 'U';

  return (
    <View style={s.root}>
      <View style={s.header}>
        <Text style={s.title}>Messages</Text>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <TouchableOpacity 
            style={s.editBtn}
            onPress={() => router.push('/(tabs)/friends' as any)}
          >
            <MaterialIcons name="people" size={18} color="#ffffff" />
          </TouchableOpacity>
          <TouchableOpacity style={s.editBtn}>
            <MaterialIcons name="edit" size={18} color="#ffffff" />
          </TouchableOpacity>
        </View>
      </View>

      <View style={s.content}>
        {/* Search */}
        <View style={s.searchBar}>
          <MaterialIcons name="search" size={16} color="#64748b" />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search conversations & messages..."
            placeholderTextColor="#64748b"
            style={s.searchInput}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <MaterialIcons name="close" size={16} color="#64748b" />
            </TouchableOpacity>
          )}
        </View>

        {/* Filter Chips */}
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={FILTERS}
          keyExtractor={(f) => f}
          style={s.chipRow}
          renderItem={({ item: f }) => (
            <TouchableOpacity
              onPress={() => setActiveFilter(f)}
              style={[s.chip, activeFilter === f && s.chipActive]}
            >
              <Text style={[s.chipText, activeFilter === f && s.chipTextActive]}>{f}</Text>
            </TouchableOpacity>
          )}
        />

        {/* States */}
        {isLoading && <ActivityIndicator size="large" color="#3b82f6" style={{ marginTop: 40 }} />}
        {error && <Text style={s.errorText}>{error}</Text>}
        {!isLoading && !error && filtered.length === 0 && (
          <View style={s.emptyState}>
            <MaterialIcons name="chat-bubble-outline" size={40} color="#334155" />
            <Text style={s.emptyTitle}>No conversations found</Text>
            <Text style={s.emptySubtitle}>Start a new conversation to get going!</Text>
          </View>
        )}

        {/* Conversations List */}
        {!isLoading && (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item._id}
            contentContainerStyle={{ gap: 8, paddingBottom: 100 }}
            renderItem={({ item, index }) => {
              const name = getName(item);
              const isGroup = item.isGroup || item.type === 'group';
              const isOnline = item.participants?.[0]?.isOnline || false;
              const [c1, c2] = getAvatarColors(index);

              return (
                <TouchableOpacity
                  onPress={() => router.push(`/(tabs)/chats/${item._id}` as any)}
                  style={s.convRow}
                >
                  <View style={s.convAvatarWrap}>
                    <View style={[s.convAvatar, { backgroundColor: c1 }]}>
                      <Text style={s.convAvatarText}>{getInitials(name)}</Text>
                    </View>
                    {isOnline && !isGroup && <View style={s.onlineDot} />}
                    {isGroup && (
                      <View style={s.groupBadge}>
                        <MaterialIcons name="group" size={8} color="#ffffff" />
                      </View>
                    )}
                  </View>

                  <View style={s.convBody}>
                    <View style={s.convTopRow}>
                      <Text style={s.convName} numberOfLines={1}>{name}</Text>
                      <Text style={s.convTime}>
                        {item.lastMessageAt
                          ? new Date(item.lastMessageAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                          : ''}
                      </Text>
                    </View>
                    <Text style={s.convPreview} numberOfLines={1}>
                      {item.lastMessage?.content || 'No messages yet'}
                    </Text>
                  </View>

                  {item.unreadCount > 0 && (
                    <View style={s.unreadBadge}>
                      <Text style={s.unreadText}>{item.unreadCount}</Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            }}
          />
        )}
      </View>
    </View>
  );
}

const GLASS = {
  backgroundColor: 'rgba(15, 23, 42, 0.75)',
  borderWidth: 1,
  borderColor: 'rgba(255, 255, 255, 0.1)',
};

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingBottom: 14,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 8 : 8,
    backgroundColor: '#090d16',
  },
  title: { fontSize: 22, fontWeight: 'bold', color: '#ffffff' },
  editBtn: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: '#1d4ed8', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#3b82f6', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4, shadowRadius: 8, elevation: 6,
  },
  content: { flex: 1, paddingHorizontal: 16, gap: 12 },
  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    ...GLASS, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10,
  },
  searchInput: { flex: 1, color: '#ffffff', fontSize: 13 },
  chipRow: { flexGrow: 0 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 14,
    marginRight: 8, ...GLASS,
  },
  chipActive: { backgroundColor: '#1d4ed8', borderColor: '#3b82f6' },
  chipText: { fontSize: 12, fontWeight: '600', color: '#64748b' },
  chipTextActive: { color: '#ffffff' },
  convRow: {
    flexDirection: 'row', alignItems: 'center',
    ...GLASS, borderRadius: 20, padding: 12, gap: 12,
  },
  convAvatarWrap: { position: 'relative' },
  convAvatar: {
    width: 50, height: 50, borderRadius: 25,
    alignItems: 'center', justifyContent: 'center',
  },
  convAvatarText: { color: '#ffffff', fontWeight: 'bold', fontSize: 16 },
  onlineDot: {
    position: 'absolute', bottom: 1, right: 1,
    width: 13, height: 13, borderRadius: 7,
    backgroundColor: '#22c55e', borderWidth: 2, borderColor: '#090d16',
  },
  groupBadge: {
    position: 'absolute', bottom: 0, right: 0,
    width: 16, height: 16, borderRadius: 8,
    backgroundColor: '#6366f1', borderWidth: 2, borderColor: '#090d16',
    alignItems: 'center', justifyContent: 'center',
  },
  convBody: { flex: 1 },
  convTopRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  convName: { color: '#ffffff', fontWeight: 'bold', fontSize: 14, flex: 1 },
  convTime: { color: '#475569', fontSize: 11 },
  convPreview: { color: '#94a3b8', fontSize: 13 },
  unreadBadge: {
    backgroundColor: '#1d4ed8', borderRadius: 12,
    width: 22, height: 22, alignItems: 'center', justifyContent: 'center',
  },
  unreadText: { color: '#ffffff', fontSize: 10, fontWeight: 'bold' },
  errorText: { color: '#f43f5e', textAlign: 'center', marginTop: 20 },
  emptyState: { alignItems: 'center', marginTop: 60, gap: 8 },
  emptyTitle: { color: '#475569', fontSize: 15, fontWeight: 'bold' },
  emptySubtitle: { color: '#334155', fontSize: 12 },
});
