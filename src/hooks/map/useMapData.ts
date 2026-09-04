import { useState, useEffect } from 'react';
import { locationApi } from '../../../src/services/locationApi';

export function useMapData(region: any, activeLayer: string) {
  const [markers, setMarkers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchMapData = async () => {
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
          let lat = item.location?.coordinates?.[1] || item.lat || (region.latitude + (Math.random() * 0.02 - 0.01));
          let lng = item.location?.coordinates?.[0] || item.lng || (region.longitude + (Math.random() * 0.02 - 0.01));
          
          if (item.type === 'dating') {
             lat += (Math.random() - 0.5) * 0.018;
             lng += (Math.random() - 0.5) * 0.018;
          }

          return {
            id: item._id || item.id || i.toString(),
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
  };

  useEffect(() => {
    fetchMapData();
  }, [activeLayer]);

  return { markers, setMarkers, loading, fetchMapData };
}
