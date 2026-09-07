import { useState, useEffect, useRef } from 'react';
// Alert intentionally removed — discovery results are surfaced via activityFeed, not modal alerts
import { socketClient } from '../../core/socket/socketClient';

export function useRealTime(setMarkers: any, setLoading: any) {
  const [discoveryResults, setDiscoveryResults] = useState<any[]>([]);
  const [activityFeed, setActivityFeed] = useState<{ id: number; emoji: string; text: string; time: string }[]>([]);
  const activityIdRef = useRef(0);

  useEffect(() => {
    const socket = socketClient.getSocket();
    if (!socket) return;

    const handleUserLocationUpdate = (data: any) => {
      setMarkers((prev: any) => {
        const existing = prev.find((m: any) => m.id === data.userId);
        if (existing) {
          return prev.map((m: any) => m.id === data.userId ? { ...m, latitude: data.latitude, longitude: data.longitude } : m);
        }
        return prev;
      });
    };

    const handleDiscoveryResults = (data: any) => {
      setLoading(false);
      const results = data.users || data.events || data.voiceRooms || [];
      setDiscoveryResults(results);
      // Surface result count via activity feed — avoids blocking Alert storm
      // if the backend fires multiple rapid discovery:results updates
      if (results.length > 0) {
        const id = activityIdRef.current++;
        setActivityFeed((prev: any) => [
          { id, emoji: '🔍', text: `Found ${results.length} ${data.users ? 'users' : data.events ? 'events' : 'rooms'} nearby`, time: 'Just now' },
          ...prev
        ].slice(0, 10));
      }
    };

    socket.on('user:location-update', handleUserLocationUpdate);
    socket.on('discovery:results', handleDiscoveryResults);

    const handleNearbyEvent = (data: any) => {
      const id = activityIdRef.current++;
      setActivityFeed((prev: any) => [{ id, emoji: '🎉', text: `New event: ${data.title || 'Happening'} nearby`, time: 'Just now' }, ...prev].slice(0, 10));
    };
    const handleVoiceRoomCreated = (data: any) => {
      const id = activityIdRef.current++;
      setActivityFeed((prev: any) => [{ id, emoji: '🎤', text: `${data.hostName || 'Someone'} started a Voice Room`, time: 'Just now' }, ...prev].slice(0, 10));
    };
    const handleFriendNearby = (data: any) => {
      const id = activityIdRef.current++;
      setActivityFeed((prev: any) => [{ id, emoji: '👋', text: `${data.name || 'A friend'} is nearby`, time: 'Just now' }, ...prev].slice(0, 10));
    };

    socket.on('events:nearby', handleNearbyEvent);
    socket.on('voice-room:created', handleVoiceRoomCreated);
    socket.on('friend:nearby', handleFriendNearby);

    return () => {
      socket.off('user:location-update', handleUserLocationUpdate);
      socket.off('discovery:results', handleDiscoveryResults);
      socket.off('events:nearby', handleNearbyEvent);
      socket.off('voice-room:created', handleVoiceRoomCreated);
      socket.off('friend:nearby', handleFriendNearby);
    };
  }, [setMarkers, setLoading]);

  return { discoveryResults, activityFeed };
}
