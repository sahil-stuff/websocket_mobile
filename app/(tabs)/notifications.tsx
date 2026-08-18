import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator, SafeAreaView } from 'react-native';
import { axiosClient } from '../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../src/core/api/endpoints';
import NotificationItem from '../../src/components/notifications/NotificationItem';

export default function NotificationsScreen() {
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchNotifications = async () => {
    try {
      // @ts-ignore
      const res = await axiosClient.get(ENDPOINTS.NOTIFICATIONS?.GET_ALL || '/notifications');
      setNotifications(res.data?.data || res.data || []);
    } catch (e) {
      console.log('Failed to fetch notifications', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, []);

  const handleRead = async (id: string) => {
    try {
      // @ts-ignore
      await axiosClient.put(ENDPOINTS.NOTIFICATIONS?.MARK_READ(id) || `/notifications/${id}/read`);
      setNotifications(prev => prev.map(n => n._id === id ? { ...n, read: true } : n));
    } catch (e) {
      console.log('Failed to mark read', e);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      setNotifications(prev => prev.filter(n => n._id !== id));
      // Assume delete endpoint exists, maybe ENDPOINTS.NOTIFICATIONS.DELETE(id)
      // await axiosClient.delete(`/api/notifications/${id}`);
    } catch (e) {
      console.log('Failed to delete', e);
    }
  };

  const handleAction = async (action: string, id: string, relatedHandle?: string) => {
    console.log(`Action: ${action} on notification ${id}`);
    try {
      if (action === 'accept' && relatedHandle) {
        await axiosClient.post(ENDPOINTS.FRIENDS.ACCEPT, { from: relatedHandle });
      } else if (action === 'decline' && relatedHandle) {
        await axiosClient.post(ENDPOINTS.FRIENDS.REJECT, { from: relatedHandle });
      }
      handleRead(id); // Optimistically mark read and hide action buttons
    } catch (err) {
      console.error('Failed to handle friend request action:', err);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#3b82f6" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Notifications</Text>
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
            <Text style={styles.emptyText}>No notifications yet.</Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0f172a' },
  header: { padding: 16, borderBottomWidth: 1, borderBottomColor: '#1e293b' },
  title: { fontSize: 24, fontWeight: 'bold', color: '#fff' },
  empty: { padding: 40, alignItems: 'center' },
  emptyText: { color: '#64748b', fontSize: 16 }
});
