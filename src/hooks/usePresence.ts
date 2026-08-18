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
    const socket = socketClient.getSocket();
    if (!socket) return;

    // Announce ourselves as online and request friends list
    socket.emit('presence:update', { status: 'online' });
    socket.emit('presence:friends');

    // Start heartbeat
    if (!heartbeatInterval) {
      heartbeatInterval = setInterval(() => {
        socketClient.getSocket()?.emit('presence:heartbeat');
      }, 30000);
    }

    // Inbound presence events
    const onFriendsList = (data: { friends: Array<{ userId: string; status: 'online' | 'away' | 'busy' | 'offline'; lastSeen?: string }> }) => {
      if (data?.friends) dispatch(setPresenceList(data.friends));
    };
    const onFriendOnline = (data: { userId: string }) => {
      dispatch(setUserOnline({ userId: data.userId }));
    };
    const onFriendOffline = (data: { userId: string; lastSeen?: string }) => {
      dispatch(setUserOffline({ userId: data.userId, lastSeen: data.lastSeen }));
    };
    const onStatusUpdate = (data: { userId: string; status: 'online' | 'away' | 'busy' | 'offline' }) => {
      dispatch(updateUserStatus({ userId: data.userId, status: data.status }));
    };

    socket.on('presence:friends:list', onFriendsList);
    socket.on('presence:friend-online', onFriendOnline);
    socket.on('presence:friend-offline', onFriendOffline);
    socket.on('user:status-update', onStatusUpdate);

    // App background → send away status
    const handleAppStateChange = (nextState: AppStateStatus) => {
      const s = socketClient.getSocket();
      if (!s) return;
      if (nextState === 'background' || nextState === 'inactive') {
        s.emit('presence:update', { status: 'away' });
      } else if (nextState === 'active') {
        s.emit('presence:update', { status: 'online' });
      }
    };
    const subscription = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      socket.off('presence:friends:list', onFriendsList);
      socket.off('presence:friend-online', onFriendOnline);
      socket.off('presence:friend-offline', onFriendOffline);
      socket.off('user:status-update', onStatusUpdate);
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
