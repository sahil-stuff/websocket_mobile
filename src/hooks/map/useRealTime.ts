import { useState, useEffect, useRef } from 'react';
import { socketClient } from '../../core/socket/socketClient';

export function useRealTime(setMarkers: any, setLoading: any) {
  const [discoveryResults, setDiscoveryResults] = useState<any[]>([]);
  const [activityFeed, setActivityFeed] = useState<{ id: number; emoji: string; text: string; time: string }[]>([]);
  const activityIdRef = useRef(0);

  useEffect(() => {
    let activeSocket: any = null;
    const boundListeners = new Set<{ event: string; handler: (...args: any[]) => void }>();

    const bindOn = (targetSocket: any, event: string, handler: (...args: any[]) => void) => {
      targetSocket.on(event, handler);
      boundListeners.add({ event, handler });
    };

    const handleUserLocationUpdate = (data: any) => {
      if (!data || typeof data !== 'object' || data.userId == null) return;
      const targetUserId = String(data.userId);
      const rawLat = data.location?.latitude ?? data.latitude;
      const rawLng = data.location?.longitude ?? data.longitude;
      // Fail-closed on Ghost Mode / revocation / nullified coordinates
      if (
        data.ghostMode === true ||
        data.isGhostMode === true ||
        data.isVisible === false ||
        data.visibility === 'nobody' ||
        data.revoked === true ||
        rawLat == null ||
        rawLng == null
      ) {
        setMarkers((prev: any[]) => prev.filter((m: any) => String(m.id) !== targetUserId && String(m.raw?.userId ?? '') !== targetUserId));
        setDiscoveryResults((prev: any[]) => prev.filter((r: any) => String(r?._id ?? r?.id ?? r?.userId ?? '') !== targetUserId));
        return;
      }

      const latitude = typeof rawLat === 'number' ? rawLat : Number(rawLat);
      const longitude = typeof rawLng === 'number' ? rawLng : Number(rawLng);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
        return;
      }

      setMarkers((prev: any[]) => {
        const existing = prev.find((m: any) => String(m.id) === targetUserId);
        if (existing) {
          return prev.map((m: any) => String(m.id) === targetUserId ? { ...m, latitude, longitude } : m);
        }
        return prev;
      });
    };

    const handleDiscoveryResults = (data: any) => {
      setLoading(false);
      if (!data || typeof data !== 'object') return;
      const rawResults = data.users || data.events || data.voiceRooms || [];
      const results = Array.isArray(rawResults) ? rawResults : [];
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
      if (!data || typeof data !== 'object') return;
      const item = data.marker || data;
      if (!item || typeof item !== 'object') return;

      const itemId = item._id || item.id || String(Date.now());
      const rawLat = item.location?.coordinates?.[1] ?? item.latitude ?? item.lat;
      const rawLng = item.location?.coordinates?.[0] ?? item.longitude ?? item.lng;
      if (rawLat === undefined || rawLat === null || rawLng === undefined || rawLng === null) return;
      if (typeof rawLat !== 'number' && typeof rawLat !== 'string') return;
      if (typeof rawLng !== 'number' && typeof rawLng !== 'string') return;
      const lat = Number(rawLat);
      const lng = Number(rawLng);

      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return;

      const newMarker = {
        id: itemId,
        latitude: lat,
        longitude: lng,
        title: item.title || item.name || 'New Item',
        subtitle: item.description || item.category || 'Just created',
        type: item.type || item.layer || data.serviceType || 'event',
        status: 'active',
        avatar: item.coverImage || item.imageUrl || item.avatar || null,
        raw: item,
      };

      setMarkers((prev: any[]) => {
        if (prev.some(m => String(m.id) === String(itemId))) {
          return prev.map(m => (String(m.id) === String(itemId) ? { ...m, ...newMarker } : m));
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
      if (!data || typeof data !== 'object') return;
      const revokedId = data.entityId ?? data.userId ?? data.id;
      if (revokedId === undefined || revokedId === null || revokedId === '') return;
      const revokedKey = String(revokedId);
      setMarkers((prev: any[]) =>
        prev.filter((m) => String(m.id) !== revokedKey && String(m.raw?.userId ?? '') !== revokedKey && String(m.raw?._id ?? '') !== revokedKey)
      );
      setDiscoveryResults((prev: any[]) =>
        prev.filter((r: any) => String(r?._id ?? r?.id ?? r?.userId ?? '') !== revokedKey)
      );
    };

    const handleNearbyEvent = (data: any) => {
      if (!data || typeof data !== 'object') return;
      const id = activityIdRef.current++;
      setActivityFeed((prev: any) => [{ id, emoji: '🎉', text: `New event: ${data.title || 'Happening'} nearby`, time: 'Just now' }, ...prev].slice(0, 10));
    };
    const handleVoiceRoomCreated = (data: any) => {
      if (!data || typeof data !== 'object') return;
      const id = activityIdRef.current++;
      const hostName = data.hostName || data.host?.name || data.host?.displayName || data.createdBy?.name || 'Someone';
      setActivityFeed((prev: any) => [{ id, emoji: '🎤', text: `${hostName} started a Voice Room`, time: 'Just now' }, ...prev].slice(0, 10));
    };
    const handleFriendNearby = (data: any) => {
      if (!data || typeof data !== 'object') return;
      const id = activityIdRef.current++;
      setActivityFeed((prev: any) => [{ id, emoji: '👋', text: `${data.name || 'A friend'} is nearby`, time: 'Just now' }, ...prev].slice(0, 10));
    };

    const attachMapListeners = (targetSocket: any) => {
      // Event names below are verified against the backend's actual `io.emit(...)` calls
      bindOn(targetSocket, 'location:update', handleUserLocationUpdate);
      bindOn(targetSocket, 'discovery:results', handleDiscoveryResults);
      bindOn(targetSocket, 'marker:created', handleMarkerCreated);
      bindOn(targetSocket, 'entity:revoked', handleEntityRevoked);
      bindOn(targetSocket, 'user:offline', handleEntityRevoked);
      bindOn(targetSocket, 'events:nearby', handleNearbyEvent);
      bindOn(targetSocket, 'voice-channel:created', handleVoiceRoomCreated);
      bindOn(targetSocket, 'friend:nearby', handleFriendNearby);
    };

    const unbindFromActiveSocket = () => {
      if (!activeSocket) return;
      activeSocket.off('connect', handleReconnect);
      boundListeners.forEach(({ event, handler }) => {
        activeSocket.off(event, handler);
      });
      boundListeners.clear();
      activeSocket = null;
    };

    const handleReconnect = () => {
      if (!activeSocket) return;
      boundListeners.forEach(({ event, handler }) => {
        activeSocket.off(event, handler);
      });
      boundListeners.clear();
      attachMapListeners(activeSocket);
    };

    const bindToSocket = (nextSocket: any) => {
      if (activeSocket === nextSocket) return;
      unbindFromActiveSocket();
      if (!nextSocket) return;
      activeSocket = nextSocket;
      attachMapListeners(activeSocket);
      activeSocket.on('connect', handleReconnect);
    };

    bindToSocket(socketClient.getSocket());
    const unsubscribeSocketChange = socketClient.onSocketChange((nextSocket) => {
      bindToSocket(nextSocket);
    });

    return () => {
      unsubscribeSocketChange();
      unbindFromActiveSocket();
    };
  }, [setMarkers, setLoading]);

  return { discoveryResults, activityFeed };
}
