import React, { useRef, useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

interface LeafletMapViewProps {
  region: { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
  currentLocation?: { latitude: number; longitude: number } | null;
  routeCoords?: [number, number][]; // [lat, lng][]
  markers: any[];
  onMarkerPress: (marker: any) => void;
  onLongPress?: (coordinate: { latitude: number; longitude: number }) => void;
}

export const LeafletMapView: React.FC<LeafletMapViewProps> = ({ 
  region, 
  currentLocation,
  routeCoords,
  markers, 
  onMarkerPress,
  onLongPress
}) => {
  const webviewRef = useRef<WebView>(null);

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
        <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
        <style>
          body { padding: 0; margin: 0; background: #020617; }
          html, body, #map { height: 100%; width: 100%; }
          .leaflet-tile {
            filter: invert(100%) hue-rotate(180deg) brightness(95%) contrast(90%);
          }
          .custom-marker {
            border-radius: 50%;
            border: 2px solid white;
            display: flex;
            align-items: center;
            justify-content: center;
            color: white;
            font-weight: bold;
            font-size: 12px;
            font-family: sans-serif;
            box-shadow: 0 4px 8px rgba(0,0,0,0.5);
          }
          .user-marker {
            width: 16px;
            height: 16px;
            background-color: #3b82f6;
            border-radius: 50%;
            border: 3px solid white;
            box-shadow: 0 0 10px rgba(59, 130, 246, 0.8);
          }
          .user-marker::after {
            content: '';
            position: absolute;
            top: -10px; left: -10px; right: -10px; bottom: -10px;
            border-radius: 50%;
            border: 2px solid rgba(59, 130, 246, 0.5);
            animation: pulse 2s infinite;
          }
          @keyframes pulse {
            0% { transform: scale(0.5); opacity: 1; }
            100% { transform: scale(1.5); opacity: 0; }
          }
          /* Custom Location Button */
          .leaflet-control-locate {
            background-color: #0f172a;
            border: 1px solid rgba(255,255,255,0.1);
            border-radius: 8px;
            width: 44px;
            height: 44px;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            box-shadow: 0 4px 6px rgba(0,0,0,0.3);
          }
          .leaflet-control-locate svg {
            fill: #3b82f6;
            width: 24px;
            height: 24px;
          }
        </style>
      </head>
      <body>
        <div id="map"></div>
        <script>
          const map = L.map('map', { zoomControl: false }).setView([${region.latitude}, ${region.longitude}], 14);
          
          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: ''
          }).addTo(map);

          // Add Current Location Button
          const LocateControl = L.Control.extend({
            options: { position: 'bottomright' },
            onAdd: function (map) {
              const container = L.DomUtil.create('div', 'leaflet-bar leaflet-control leaflet-control-locate');
              container.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm8.94 3c-.46-4.17-3.77-7.48-7.94-7.94V1h-2v2.06C6.83 3.52 3.52 6.83 3.06 11H1v2h2.06c.46 4.17 3.77 7.48 7.94 7.94V23h2v-2.06c4.17-.46 7.48-3.77 7.94-7.94H23v-2h-2.06zM12 19c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z"/></svg>';
              container.onclick = function() {
                window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'CENTER_CURRENT_LOCATION' }));
              }
              return container;
            }
          });
          map.addControl(new LocateControl());

          let currentMarkers = {};
          let userLocationMarker = null;
          let routePolyline = null;

          function updateMarkers(markers) {
            Object.keys(currentMarkers).forEach(id => map.removeLayer(currentMarkers[id]));
            currentMarkers = {};

            markers.forEach(m => {
              const el = document.createElement('div');
              el.className = 'custom-marker';
              el.style.backgroundColor = getMarkerColor(m.type);
              el.style.width = '36px';
              el.style.height = '36px';
              el.innerHTML = m.title.substring(0, 2).toUpperCase();

              const icon = L.divIcon({ html: el.outerHTML, className: '', iconSize: [36, 36], iconAnchor: [18, 18] });
              const marker = L.marker([m.latitude, m.longitude], { icon }).addTo(map);
              marker.on('click', () => {
                window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MARKER_PRESS', id: m.id }));
              });
              currentMarkers[m.id] = marker;
            });
          }

          function updateUserLocation(lat, lng) {
            if (userLocationMarker) {
              userLocationMarker.setLatLng([lat, lng]);
            } else {
              const icon = L.divIcon({ html: '<div class="user-marker"></div>', className: '', iconSize: [16, 16], iconAnchor: [8, 8] });
              userLocationMarker = L.marker([lat, lng], { icon, zIndexOffset: 1000 }).addTo(map);
            }
          }

          function drawRoute(coords) {
            if (routePolyline) {
              map.removeLayer(routePolyline);
            }
            if (coords && coords.length > 0) {
              routePolyline = L.polyline(coords, { color: '#3b82f6', weight: 4, dashArray: '10, 10' }).addTo(map);
              map.fitBounds(routePolyline.getBounds(), { padding: [50, 50] });
            }
          }

          function getMarkerColor(type) {
            switch (type) {
              case 'event': return '#22c55e';
              case 'dating': return '#ec4899';
              case 'business': return '#f59e0b';
              case 'user': 
              default: return '#3b82f6';
            }
          }

          map.on('contextmenu', function(e) {
            window.ReactNativeWebView.postMessage(JSON.stringify({ 
              type: 'LONG_PRESS', 
              lat: e.latlng.lat, 
              lng: e.latlng.lng 
            }));
          });

          const handleMessage = function(event) {
            const data = JSON.parse(event.data);
            if (data.type === 'UPDATE_MARKERS') {
              updateMarkers(data.markers);
            } else if (data.type === 'SET_VIEW') {
              map.setView([data.lat, data.lng], 14);
            } else if (data.type === 'UPDATE_USER_LOCATION') {
              updateUserLocation(data.lat, data.lng);
            } else if (data.type === 'DRAW_ROUTE') {
              drawRoute(data.coords);
            }
          };

          document.addEventListener('message', handleMessage);
          window.addEventListener('message', handleMessage);
        </script>
      </body>
    </html>
  `;

  useEffect(() => {
    webviewRef.current?.postMessage(JSON.stringify({ type: 'UPDATE_MARKERS', markers }));
  }, [markers]);

  useEffect(() => {
    webviewRef.current?.postMessage(JSON.stringify({ type: 'SET_VIEW', lat: region.latitude, lng: region.longitude }));
  }, [region.latitude, region.longitude]);

  useEffect(() => {
    if (currentLocation) {
      webviewRef.current?.postMessage(JSON.stringify({ 
        type: 'UPDATE_USER_LOCATION', 
        lat: currentLocation.latitude, 
        lng: currentLocation.longitude 
      }));
    }
  }, [currentLocation]);

  useEffect(() => {
    webviewRef.current?.postMessage(JSON.stringify({ 
      type: 'DRAW_ROUTE', 
      coords: routeCoords || [] 
    }));
  }, [routeCoords]);

  return (
    <View style={StyleSheet.absoluteFillObject}>
      <WebView
        ref={webviewRef}
        source={{ html }}
        style={{ flex: 1, backgroundColor: '#020617' }}
        onMessage={(event) => {
          try {
            const data = JSON.parse(event.nativeEvent.data);
            if (data.type === 'MARKER_PRESS') {
              const marker = markers.find(m => m.id === data.id);
              if (marker) onMarkerPress(marker);
            } else if (data.type === 'LONG_PRESS' && onLongPress) {
              onLongPress({ latitude: data.lat, longitude: data.lng });
            } else if (data.type === 'CENTER_CURRENT_LOCATION') {
              if (currentLocation) {
                webviewRef.current?.postMessage(JSON.stringify({ 
                  type: 'SET_VIEW', 
                  lat: currentLocation.latitude, 
                  lng: currentLocation.longitude 
                }));
              } else {
                import('react-native').then(({ Alert }) => {
                   Alert.alert('GPS Unavailable', 'Please enable location in your emulator settings (Extended Controls > Location) to use this feature.');
                });
              }
            }
          } catch (e) {}
        }}
        scrollEnabled={false}
        bounces={false}
      />
    </View>
  );
};
