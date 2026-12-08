import { useState, useEffect, useRef } from 'react';
import { socketClient } from '../../core/socket/socketClient';

export function useRealTime(setMarkers: any, setLoading: any) {
  const [discoveryResults, setDiscoveryResults] = useState<any[]>([]);
  const [activityFeed, setActivityFeed] = useState<{ id: number; emoji: string; text: string; time: string }[]>([]);
  const activityIdRef = useRef(0);

  useEffect(() => {
    const socket = socketClient.getSocket();
    if (!socket) return;

    const handleUserLocationUpdate = (data: any) => {
      // Backend emits 'location:update' with a nested `location` object, not flat lat/lng
      const latitude = data.location?.latitude ?? data.latitude;
      const longitude = data.location?.longitude ?? data.longitude;
      if (latitude == null || longitude == null) return;
      setMarkers((prev: any) => {
        const existing = prev.find((m: any) => m.id === data.userId);
        if (existing) {
          return prev.map((m: any) => m.id === data.userId ? { ...m, latitude, longitude } : m);
        }
        return prev;
      });
    };

    const handleDiscoveryResults = (data: any) => {
      setLoading(false);
      const results = data.users || data.events || data.voiceRooms || [];
      setDiscoveryResults(results);
      if (results.length > 0) {
        const id = activityIdRef.current++;
        setActivityFeed((prev: any) => [
          { id, emoji: '🔍', text: `Found ${results.length} ${data.users ? 'users' : data.events ? 'events' : 'rooms'} nearby`, time: 'Just now' },
          ...prev
        ].slice(0, 10));
      }
    };

    const handleMarkerCreated = (data: any) => {
      const item = data.marker || data;
      if (!item) return;

      const itemId = item._id || item.id || String(Date.now());
      let lat = item.location?.coordinates?.[1] || item.latitude || item.lat;
      let lng = item.location?.coordinates?.[0] || item.longitude || item.lng;

      if (!lat || !lng) return;

      const newMarker = {
        id: itemId,
        latitude: parseFloat(lat),
        longitude: parseFloat(lng),
        title: item.title || item.name || 'New Item',
        subtitle: item.description || item.category || 'Just created',
        type: item.type || item.layer || data.serviceType || 'event',
        status: 'active',
        avatar: item.coverImage || item.imageUrl || item.avatar || null,
        raw: item,
      };

      setMarkers((prev: any[]) => {
        if (prev.some(m => m.id === itemId)) {
          return prev.map(m => (m.id === itemId ? { ...m, ...newMarker } : m));
        }
        return [newMarker, ...prev];
      });

      const id = activityIdRef.current++;
      setActivityFeed((prev: any) => [
        { id, emoji: '📍', text: `New ${newMarker.type}: ${newMarker.title}`, time: 'Just now' },
        ...prev
      ].slice(0, 10));
    };

    const handleEntityRevoked = (data: any) => {
      const revokedId = data?.entityId || data?.userId || data?.id;
      if (!revokedId) return;
      setMarkers((prev: any[]) => prev.filter((m) => String(m.id) !== String(revokedId)));
    };

    // Event names below are verified against the backend's actual `io.emit(...)` calls
    socket.on('location:update', handleUserLocationUpdate);
    socket.on('discovery:results', handleDiscoveryResults);
    socket.on('marker:created', handleMarkerCreated);
    socket.on('entity:revoked', handleEntityRevoked);

    const handleNearbyEvent = (data: any) => {
      const id = activityIdRef.current++;
      setActivityFeed((prev: any) => [{ id, emoji: '🎉', text: `New event: ${data.title || 'Happening'} nearby`, time: 'Just now' }, ...prev].slice(0, 10));
    };
    const handleVoiceRoomCreated = (data: any) => {
      const id = activityIdRef.current++;
      const hostName = data.hostName || data.host?.name || data.host?.displayName || data.createdBy?.name || 'Someone';
      setActivityFeed((prev: any) => [{ id, emoji: '🎤', text: `${hostName} started a Voice Room`, time: 'Just now' }, ...prev].slice(0, 10));
    };
    const handleFriendNearby = (data: any) => {
      const id = activityIdRef.current++;
      setActivityFeed((prev: any) => [{ id, emoji: '👋', text: `${data.name || 'A friend'} is nearby`, time: 'Just now' }, ...prev].slice(0, 10));
    };

    socket.on('events:nearby', handleNearbyEvent);
    socket.on('voice-channel:created', handleVoiceRoomCreated);
    socket.on('friend:nearby', handleFriendNearby);

    return () => {
      socket.off('location:update', handleUserLocationUpdate);
      socket.off('discovery:results', handleDiscoveryResults);
      socket.off('marker:created', handleMarkerCreated);
      socket.off('entity:revoked', handleEntityRevoked);
      socket.off('events:nearby', handleNearbyEvent);
      socket.off('voice-channel:created', handleVoiceRoomCreated);
      socket.off('friend:nearby', handleFriendNearby);
    };
  }, [setMarkers, setLoading]);

  return { discoveryResults, activityFeed };
}
