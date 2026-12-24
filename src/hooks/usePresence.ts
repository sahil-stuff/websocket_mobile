import { useEffect, useCallback } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { socketClient } from '../core/socket/socketClient';
import { RootState } from '../store';
import {
  setUserOnline, setUserOffline, setPresenceList, updateUserStatus,
} from '../features/presence/presenceSlice';

let heartbeatInterval: ReturnType<typeof setInterval> | null = null;

export function usePresence() {
  const dispatch = useDispatch();
  const onlineUsers = useSelector((state: RootState) => (state.presence as any).onlineUsers as Record<string, string>);

  useEffect(() => {
    // Inbound presence events
    const onFriendsList = (data: { friends?: Array<{ userId: string; status: 'online' | 'away' | 'busy' | 'offline'; lastSeen?: string }> }) => {
      if (data?.friends) dispatch(setPresenceList(data.friends));
    };
    const onUserOnline = (data: { userId?: string }) => {
      if (data?.userId) dispatch(setUserOnline({ userId: data.userId }));
    };
    const onUserOffline = (data: { userId?: string; lastSeen?: string }) => {
      if (data?.userId) dispatch(setUserOffline({ userId: data.userId, lastSeen: data.lastSeen }));
    };
    const onUserStatus = (data: { userId?: string; status?: 'online' | 'away' | 'busy' | 'offline' }) => {
      if (data?.userId && data?.status) {
        dispatch(updateUserStatus({ userId: data.userId, status: data.status }));
      }
    };

    const unsubscribeSocket = socketClient.onSocketChange((socket) => {
      if (!socket) return;

      const announceAndSyncFriends = () => {
        socket.emit('presence:update', { status: 'online' });
        socket.emit('presence:friends');
      };

      if (socket.connected) {
        announceAndSyncFriends();
      }

      socket.on('connect', announceAndSyncFriends);
      socket.on('presence:friends:list', onFriendsList);
      socket.on('user:online', onUserOnline);
      socket.on('user:offline', onUserOffline);
      socket.on('user:status', onUserStatus);
      socket.on('presence:friend-online', onUserOnline);
      socket.on('presence:friend-offline', onUserOffline);
      socket.on('user:status-update', onUserStatus);

      return () => {
        socket.off('connect', announceAndSyncFriends);
        socket.off('presence:friends:list', onFriendsList);
        socket.off('user:online', onUserOnline);
        socket.off('user:offline', onUserOffline);
        socket.off('user:status', onUserStatus);
        socket.off('presence:friend-online', onUserOnline);
        socket.off('presence:friend-offline', onUserOffline);
        socket.off('user:status-update', onUserStatus);
      };
    });

    // Start heartbeat
    if (!heartbeatInterval) {
      heartbeatInterval = setInterval(() => {
        socketClient.getSocket()?.emit('presence:heartbeat');
      }, 30000);
    }

    // App background → send away status
    const handleAppStateChange = (nextState: AppStateStatus) => {
      const s = socketClient.getSocket();
      if (!s) return;
      if (nextState === 'background' || nextState === 'inactive') {
        s.emit('presence:update', { status: 'away' });
      } else if (nextState === 'active') {
        s.emit('presence:update', { status: 'online' });
        s.emit('presence:friends');
      }
    };
    const subscription = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      unsubscribeSocket();
      subscription.remove();
      if (heartbeatInterval) {
        clearInterval(heartbeatInterval);
        heartbeatInterval = null;
      }
    };
  }, [dispatch]);

  const isOnline = useCallback((userId: string): boolean => {
    return onlineUsers?.[userId] === 'online';
  }, [onlineUsers]);

  return { isOnline, onlineUsers };
}
