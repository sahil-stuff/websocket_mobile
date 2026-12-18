import { useState, useEffect, useCallback, useRef } from 'react';
import { locationApi } from '../../services/locationApi';

export function useMapData(region: any, activeLayer: string) {
  const [markers, setMarkers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lastFetchedRef = useRef<{ lat: number; lng: number; latDelta: number; layer: string } | null>(null);
  const requestGenRef = useRef(0);

  const fetchMapData = useCallback(
    async (force: boolean = false) => {
      const layerParam = activeLayer === 'All' ? 'all' : activeLayer.toLowerCase();
      const lat = region?.latitude ?? 28.6139;
      const lng = region?.longitude ?? 77.209;
      const latDelta = region?.latitudeDelta ?? 0.05;
      const lngDelta = region?.longitudeDelta ?? 0.05;

      if (!force && lastFetchedRef.current) {
        const latDiff = Math.abs(lat - lastFetchedRef.current.lat);
        const lngDiff = Math.abs(lng - lastFetchedRef.current.lng);
        const zoomDiff = Math.abs(latDelta - lastFetchedRef.current.latDelta);
        if (latDiff < 0.0045 && lngDiff < 0.0045 && zoomDiff < 0.01 && lastFetchedRef.current.layer === layerParam) {
          return;
        }
      }

      const gen = ++requestGenRef.current;
      setLoading(true);
      setError(null);

      try {
        const clampLat = (v: number) => Math.max(-90, Math.min(90, v));
        const clampLng = (v: number) => Math.max(-180, Math.min(180, v));
        const bounds = {
          neLat: clampLat(lat + latDelta / 2),
          neLng: clampLng(lng + lngDelta / 2),
          swLat: clampLat(lat - latDelta / 2),
          swLng: clampLng(lng - lngDelta / 2),
        };

        const normalizedV2Layer =
          layerParam === 'business' || layerParam === 'businesses' || layerParam === 'deals'
            ? 'businesses'
            : layerParam === 'group' || layerParam === 'groups'
            ? 'groups'
            : layerParam === 'channel' || layerParam === 'channels'
            ? 'channels'
            : layerParam === 'all'
            ? 'businesses,groups,channels'
            : null;

        let v2Res: any = null;
        let v1Res: any = null;
        let anySuccess = false;

        if (normalizedV2Layer) {
          try {
            v2Res = await locationApi.getMapDataV2({
              lat: clampLat(lat),
              lng: clampLng(lng),
              radius: 50,
              bbox: `${bounds.swLng},${bounds.swLat},${bounds.neLng},${bounds.neLat}`,
              layers: normalizedV2Layer,
            });
            anySuccess = true;
          } catch (e: any) {
            console.warn('[useMapData] v2 fetch error:', e?.message || e);
          }
        }

        const needsV1 = layerParam === 'all' || !normalizedV2Layer;
        if (needsV1) {
          const v1LayersParam = layerParam === 'all' ? 'friends,events,dating' : layerParam;
          try {
            v1Res = await locationApi.getNearby({
              lat: clampLat(lat),
              lng: clampLng(lng),
              radius: 50,
              layers: v1LayersParam,
            });
            anySuccess = true;
          } catch (e: any) {
            console.warn('[useMapData] v1 fetch error:', e?.message || e);
          }
        }

        if (gen !== requestGenRef.current) return;

        if (!anySuccess) {
          setError('Unable to load nearby map data');
          return;
        }

        const collected: any[] = [];
        const pushEntity = (item: any, fallbackType: string) => {
          if (!item || typeof item !== 'object') return;
          const coords = item.location?.coordinates;
          const mLat =
            typeof item.latitude === 'number'
              ? item.latitude
              : typeof item.lat === 'number'
              ? item.lat
              : Array.isArray(coords)
              ? Number(coords[1])
              : NaN;
          const mLng =
            typeof item.longitude === 'number'
              ? item.longitude
              : typeof item.lng === 'number'
              ? item.lng
              : Array.isArray(coords)
              ? Number(coords[0])
              : NaN;
          if (!Number.isFinite(mLat) || !Number.isFinite(mLng)) return;

          collected.push({
            id: String(item.id || item._id || item.userId || `${fallbackType}-${mLat}-${mLng}`),
            latitude: mLat,
            longitude: mLng,
            title: item.title || item.name || item.displayName || item.username || 'Nearby Item',
            subtitle:
              item.subtitle ||
              item.location?.address?.formatted ||
              (typeof item.location?.address === 'string' ? item.location.address : undefined) ||
              item.category ||
              fallbackType,
            type: item.type || item.kind || fallbackType,
            isApproximate: Boolean(item.isApproximate ?? (item.precision && item.precision !== 'exact')),
            coarseRadiusMeters: typeof item.coarseRadiusMeters === 'number' ? item.coarseRadiusMeters : undefined,
            avatar: item.avatar || item.imageUrl || item.coverImage || null,
            raw: item,
          });
        };

        const extractLayers = (payload: any) => {
          const root = payload?.data?.layers || payload?.layers || payload?.data || payload || {};
          const keys: [string, string][] = [
            ['businesses', 'business'],
            ['events', 'event'],
            ['users', 'user'],
            ['friends', 'user'],
            ['dating', 'dating'],
            ['groups', 'group'],
            ['channels', 'channel'],
          ];
          keys.forEach(([k, type]) => {
            const bucket = root[k];
            const list = Array.isArray(bucket) ? bucket : Array.isArray(bucket?.entities) ? bucket.entities : [];
            list.forEach((entry: any) => pushEntity(entry, type));
          });
        };

        if (v2Res) extractLayers(v2Res);
        if (v1Res) extractLayers(v1Res);

        const deduped = Array.from(new Map(collected.map((m) => [m.id, m])).values());
        setMarkers(deduped);
        lastFetchedRef.current = { lat, lng, latDelta, layer: layerParam };
      } catch (err: any) {
        if (gen !== requestGenRef.current) return;
        console.error('[useMapData] Unexpected error:', err);
        setError(err?.message || 'Failed to sync map');
      } finally {
        if (gen === requestGenRef.current) {
          setLoading(false);
        }
      }
    },
    [activeLayer, region?.latitude, region?.longitude, region?.latitudeDelta, region?.longitudeDelta]
  );

  useEffect(() => {
    fetchMapData();
  }, [fetchMapData]);

  return { markers, setMarkers, loading, error, fetchMapData };
}
