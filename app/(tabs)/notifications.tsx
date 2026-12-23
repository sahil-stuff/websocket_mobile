import React, { useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { Feather } from '@expo/vector-icons';
import { RootState, AppDispatch } from '../../src/store';
import {
  fetchNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
  updated as updateNotification,
} from '../../src/features/notifications/notificationSlice';
import { axiosClient } from '../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../src/core/api/endpoints';
import NotificationItem from '../../src/components/notifications/NotificationItem';
import { useTheme } from '../../src/hooks/useTheme';

export default function NotificationsScreen() {
  const dispatch = useDispatch<AppDispatch>();
  const { isDark, colors } = useTheme();
  const { items: notifications, isLoading, unreadCount } = useSelector(
    (s: RootState) => s.notifications
  );

  useEffect(() => {
    dispatch(fetchNotifications());
  }, [dispatch]);

  const handleRead = useCallback((id: string) => {
    dispatch(markNotificationRead(id));
  }, [dispatch]);

  const handleDelete = useCallback((id: string) => {
    dispatch(deleteNotification(id));
  }, [dispatch]);

  const handleAction = useCallback(async (action: string, id: string, relatedHandle?: string) => {
    try {
      if (action === 'accept' && relatedHandle) {
        await axiosClient.post(ENDPOINTS.FRIENDS.ACCEPT, { from: relatedHandle });
        dispatch(updateNotification({ id, status: 'accepted', isRead: true }));
      } else if (action === 'decline' && relatedHandle) {
        await axiosClient.post(ENDPOINTS.FRIENDS.REJECT, { from: relatedHandle });
        dispatch(updateNotification({ id, status: 'declined', isRead: true }));
      }
      dispatch(markNotificationRead(id));
    } catch (err) {
      console.error('Failed to handle action:', err);
    }
  }, [dispatch]);

  if (isLoading && notifications.length === 0) {
    return (
      <View style={[styles.center, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color="#0d59f2" />
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.headerBorder }]}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Notifications</Text>
        {unreadCount > 0 && (
          <TouchableOpacity
            onPress={() => dispatch(markAllNotificationsRead())}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text style={styles.markAll}>Mark all read</Text>
          </TouchableOpacity>
        )}
      </View>
      <FlatList
        data={notifications}
        keyExtractor={item => item._id}
        renderItem={({ item }) => (
          <NotificationItem
            notification={item}
            onRead={handleRead}
            onDelete={handleDelete}
            onAction={handleAction}
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Feather name="bell-off" size={40} color={colors.textMuted} />
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No notifications yet.</Text>
          </View>
        }
        contentContainerStyle={{ flexGrow: 1 }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#090d16' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#090d16' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  title: { fontSize: 22, fontWeight: '700', color: '#f1f5f9' },
  markAll: { color: '#0d59f2', fontSize: 13, fontWeight: '600' },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, paddingTop: 80 },
  emptyText: { color: '#64748b', fontSize: 14 },
});
