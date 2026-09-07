import { useState, useEffect, useCallback, useRef } from 'react';
import { locationApi } from '../../services/locationApi';

export function useMapData(region: any, activeLayer: string) {
  const [markers, setMarkers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Deterministic jitter: use a small hash of the item id to produce
  // a stable offset rather than Math.random() which jumps on every render
  const deterministicOffset = (id: string, scale: number): number => {
    let hash = 0;
    const s = String(id);
    for (let i = 0; i < s.length; i++) { hash = (hash * 31 + s.charCodeAt(i)) & 0xffffffff; }
    return ((hash % 1000) / 1000 - 0.5) * scale;
  };

  const fetchMapData = useCallback(async () => {
    try {
      setLoading(true);
      const layerParam = activeLayer === 'All' ? 'all' : activeLayer.toLowerCase();
      
      const bounds = {
        neLat: region.latitude + region.latitudeDelta / 2,
        neLng: region.longitude + region.longitudeDelta / 2,
        swLat: region.latitude - region.latitudeDelta / 2,
        swLng: region.longitude - region.longitudeDelta / 2,
      };

      const res = await locationApi.getNearby({ 
        lat: region.latitude, 
        lng: region.longitude, 
        radius: 10000, 
        layers: layerParam,
        ...bounds,
        useCache: true 
      } as any);
      
      const data = res.data || res || [];
      if (Array.isArray(data)) {
        const apiMarkers = data.map((item: any, i: number) => {
          const itemId = item._id || item.id || String(i);
          let lat = item.location?.coordinates?.[1] || item.lat || (region.latitude + deterministicOffset(itemId + 'lat', 0.02));
          let lng = item.location?.coordinates?.[0] || item.lng || (region.longitude + deterministicOffset(itemId + 'lng', 0.02));
          
          // Dating markers use a stable privacy offset (same per session, not random)
          if (item.type === 'dating') {
             lat += deterministicOffset(itemId + 'dlat', 0.018);
             lng += deterministicOffset(itemId + 'dlng', 0.018);
          }

          return {
            id: itemId,
            latitude: lat,
            longitude: lng,
            title: item.name || item.username || item.title || 'Unknown',
            subtitle: item.description || item.bio || 'Tap to view details',
            type: item.type || item.layer || 'user',
            status: item.status || 'offline',
            avatar: item.avatar || null,
          };
        });
        setMarkers(apiMarkers);
      }
    } catch (err) {
      console.error('Error fetching map data', err);
    } finally {
      setLoading(false);
    }
  }, [activeLayer, region.latitude, region.longitude]);

  useEffect(() => {
    fetchMapData();
    // Re-fetch when layer changes or user pans to a significantly different area
  }, [fetchMapData]);

  return { markers, setMarkers, loading, fetchMapData };
}
