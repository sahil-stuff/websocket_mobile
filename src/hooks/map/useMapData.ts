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

  const lastFetchedRef = useRef<{ lat: number; lng: number; layer: string } | null>(null);

  const fetchMapData = useCallback(async (force: boolean = false) => {
    try {
      const layerParam = activeLayer === 'All' ? 'all' : activeLayer.toLowerCase();

      // Skip re-fetching if center moved less than ~500m (0.0045 deg) and layer hasn't changed (unless forced)
      if (!force && lastFetchedRef.current) {
        const latDiff = Math.abs(region.latitude - lastFetchedRef.current.lat);
        const lngDiff = Math.abs(region.longitude - lastFetchedRef.current.lng);
        if (latDiff < 0.0045 && lngDiff < 0.0045 && lastFetchedRef.current.layer === layerParam && markers.length > 0) {
          return;
        }
      }

      setLoading(true);
      lastFetchedRef.current = { lat: region.latitude, lng: region.longitude, layer: layerParam };
      
      const bounds = {
        neLat: region.latitude + region.latitudeDelta / 2,
        neLng: region.longitude + region.longitudeDelta / 2,
        swLat: region.latitude - region.latitudeDelta / 2,
        swLng: region.longitude - region.longitudeDelta / 2,
      };

      let res: any = null;
      const v2SupportedLayer = layerParam === 'businesses' || layerParam === 'groups' || layerParam === 'channels';
      if (v2SupportedLayer) {
        try {
          res = await locationApi.getMapDataV2({
            lat: region.latitude,
            lng: region.longitude,
            radius: 50,
            bbox: `${bounds.swLng},${bounds.swLat},${bounds.neLng},${bounds.neLat}`,
            layers: layerParam,
          });
        } catch {
          res = null;
        }
      }

      if (!res) {
        res = await locationApi.getNearby({ 
          lat: region.latitude, 
          lng: region.longitude, 
          radius: 50, 
          layers: layerParam,
          ...bounds,
          useCache: true 
        } as any);
      }
      
      // Extract data payload: res.data || res
      const rawData = res.data || res || [];
      let itemsList: { item: any; layerType: string }[] = [];

      if (Array.isArray(rawData)) {
        itemsList = rawData.map(item => {
          let t = (item.type || item.layer || 'user').toLowerCase();
          if (t === 'places' || t === 'place') t = 'business';
          if (t === 'events') t = 'event';
          if (t === 'businesses') t = 'business';
          if (t === 'users') t = 'user';
          return { item, layerType: t };
        });
      } else if (rawData && typeof rawData === 'object') {
        // Multi-layer object response: { events: [...], businesses: [...], places: [...], dating: [...], users: [...], ... }
        Object.keys(rawData).forEach(key => {
          if (Array.isArray(rawData[key])) {
            let mappedType = key.toLowerCase();
            if (mappedType === 'places' || mappedType === 'place' || mappedType === 'businesses') mappedType = 'business';
            else if (mappedType === 'events') mappedType = 'event';
            else if (mappedType === 'users') mappedType = 'user';
            else if (mappedType.endsWith('s')) mappedType = mappedType.slice(0, -1);

            rawData[key].forEach((item: any) => {
              const finalType = (item.type || mappedType).toLowerCase();
              itemsList.push({ item, layerType: finalType === 'places' || finalType === 'place' ? 'business' : finalType });
            });
          }
        });
      }

      const apiMarkers = itemsList.map(({ item, layerType }, i: number) => {
        const itemId = item._id || item.id || String(i);

        // Robust coordinate resolution for GeoJSON [lng, lat] vs { latitude, longitude } vs lat/lng
        let lat: number | null = null;
        let lng: number | null = null;

        if (Array.isArray(item.location?.coordinates) && item.location.coordinates.length === 2) {
          lng = parseFloat(item.location.coordinates[0]);
          lat = parseFloat(item.location.coordinates[1]);
        } else if (Array.isArray(item.center?.coordinates) && item.center.coordinates.length === 2) {
          lng = parseFloat(item.center.coordinates[0]);
          lat = parseFloat(item.center.coordinates[1]);
        } else if (Array.isArray(item.coordinates) && item.coordinates.length === 2) {
          lng = parseFloat(item.coordinates[0]);
          lat = parseFloat(item.coordinates[1]);
        } else if (item.location?.latitude !== undefined && item.location?.longitude !== undefined) {
          lat = parseFloat(item.location.latitude);
          lng = parseFloat(item.location.longitude);
        } else if (item.latitude !== undefined && item.longitude !== undefined) {
          lat = parseFloat(item.latitude);
          lng = parseFloat(item.longitude);
        } else if (item.lat !== undefined && item.lng !== undefined) {
          lat = parseFloat(item.lat);
          lng = parseFloat(item.lng);
        }

        if (lat === null || isNaN(lat) || lng === null || isNaN(lng)) {
          return null;
        }

        // Dating markers use a stable privacy offset
        if (layerType === 'dating' || item.type === 'dating') {
          lat += deterministicOffset(itemId + 'dlat', 0.018);
          lng += deterministicOffset(itemId + 'dlng', 0.018);
        }

        return {
          id: itemId,
          latitude: lat,
          longitude: lng,
          title: item.title || item.name || item.username || item.displayName || 'Unknown',
          subtitle: item.description || item.bio || item.category || item.address?.formatted || 'Tap to view details',
          type: item.type || layerType,
          category: item.category || item.genre || item.tag || null,
          status: item.status || 'active',
          avatar: item.avatar || item.coverImage || item.imageUrl || null,
          raw: item,
        };
      }).filter((m): m is NonNullable<typeof m> => m !== null);

      setMarkers(apiMarkers);
    } catch (err) {
      console.error('Error fetching map data:', err);
    } finally {
      setLoading(false);
    }
  }, [activeLayer, region.latitude, region.longitude]);

  useEffect(() => {
    if (!lastFetchedRef.current) {
      fetchMapData();
      return;
    }
    const timer = setTimeout(() => {
      fetchMapData();
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchMapData]);

  return { markers, setMarkers, loading, fetchMapData };
}
