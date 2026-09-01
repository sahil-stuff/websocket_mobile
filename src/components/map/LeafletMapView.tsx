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
          .leaflet-marker-icon {
            transition: transform 1s ease-in-out;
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
            box-shadow: 0 0 12px 4px var(--glow-color, rgba(0,0,0,0.5));
            animation: marker-glow 2s infinite alternate;
          }
          @keyframes marker-glow {
            0% { opacity: 0.8; box-shadow: 0 0 4px 1px var(--glow-color, rgba(0,0,0,0.5)); }
            100% { opacity: 1; box-shadow: 0 0 12px 4px var(--glow-color, rgba(0,0,0,0.5)); }
          }
          .user-marker {
            width: 16px;
            height: 16px;
            background-color: #3b82f6;
            border-radius: 50%;
            border: 3px solid white;
            box-shadow: 0 0 10px rgba(59, 130, 246, 0.8);
            position: relative;
          }
          .user-marker .ring {
            position: absolute;
            top: -10px; left: -10px; right: -10px; bottom: -10px;
            border-radius: 50%;
            border: 2px solid rgba(59, 130, 246, 0.5);
            animation: pulse 3s infinite;
          }
          .user-marker .ring:nth-child(1) { animation-delay: 0s; }
          .user-marker .ring:nth-child(2) { animation-delay: 1s; }
          .user-marker .ring:nth-child(3) { animation-delay: 2s; }
          @keyframes pulse {
            0% { transform: scale(0.5); opacity: 1; }
            100% { transform: scale(2.5); opacity: 0; }
          }
          #vignette {
            position: absolute;
            top: 0; left: 0; right: 0; bottom: 0;
            z-index: 500;
            pointer-events: none;
            background: radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.4) 100%);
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
        <div id="map">
          <div id="vignette"></div>
        </div>
        <script>
          const map = L.map('map', { zoomControl: false }).setView([${region.latitude}, ${region.longitude}], 14);
          
          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          }).addTo(map);

          // Dark map: use a multi-step CSS filter to produce a clean dark navy look.
          // invert(1)           → flip light to dark
          // hue-rotate(180deg)  → rotate colour wheel to cancel the teal tint
          // saturate(0.4)       → mute oversaturated colours
          // brightness(0.75)    → pull it slightly darker
          // contrast(1.15)      → sharpen road/label distinction
          const tilePane = map.getPane('tilePane');
          if (tilePane) {
            tilePane.style.filter =
              'invert(1) hue-rotate(180deg) saturate(0.4) brightness(0.75) contrast(1.15)';
          }

          // Also invert the attribution badge so it stays readable
          const attributionPane = map.getPane('attributionPane');
          if (attributionPane) {
            attributionPane.style.filter = 'invert(1) hue-rotate(180deg)';
          }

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
          let routeGlowPolyline = null;

          function updateMarkers(markers) {
            const newMarkerIds = new Set(markers.map(m => m.id));
            Object.keys(currentMarkers).forEach(id => {
              if (!newMarkerIds.has(id)) {
                map.removeLayer(currentMarkers[id]);
                delete currentMarkers[id];
              }
            });

            markers.forEach(m => {
              if (currentMarkers[m.id]) {
                currentMarkers[m.id].setLatLng([m.latitude, m.longitude]);
              } else {
                const el = document.createElement('div');
                el.className = 'custom-marker';
                const style = getMarkerStyle(m.type);
                el.setAttribute('style', 'background-color: ' + style.color + '; --glow-color: ' + style.glow + '; width: 36px; height: 36px;');
                el.innerHTML = m.title.substring(0, 2).toUpperCase();

                const icon = L.divIcon({ html: el.outerHTML, className: '', iconSize: [36, 36], iconAnchor: [18, 18] });
                const marker = L.marker([m.latitude, m.longitude], { icon }).addTo(map);
                marker.on('click', () => {
                  window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MARKER_PRESS', id: m.id }));
                });
                currentMarkers[m.id] = marker;
              }
            });
          }

          function updateUserLocation(lat, lng) {
            if (userLocationMarker) {
              userLocationMarker.setLatLng([lat, lng]);
            } else {
              const html = '<div class="user-marker"><div class="ring"></div><div class="ring"></div><div class="ring"></div></div>';
              const icon = L.divIcon({ html: html, className: '', iconSize: [16, 16], iconAnchor: [8, 8] });
              userLocationMarker = L.marker([lat, lng], { icon, zIndexOffset: 1000 }).addTo(map);
            }
          }

          function drawRoute(coords) {
            if (routePolyline) map.removeLayer(routePolyline);
            if (routeGlowPolyline) map.removeLayer(routeGlowPolyline);
            
            if (coords && coords.length > 0) {
              routeGlowPolyline = L.polyline(coords, { color: '#06b6d4', weight: 15, opacity: 0.3 }).addTo(map);
              routePolyline = L.polyline(coords, { color: '#06b6d4', weight: 5, opacity: 0.8, dashArray: '10, 10' }).addTo(map);
              map.fitBounds(routePolyline.getBounds(), { padding: [50, 50] });
            }
          }

          function getMarkerStyle(type) {
            switch (type) {
              case 'event': return { color: '#22c55e', glow: 'rgba(34,197,94,0.6)' };
              case 'dating': return { color: '#ec4899', glow: 'rgba(236,72,153,0.6)' };
              case 'business': return { color: '#f59e0b', glow: 'rgba(245,158,11,0.6)' };
              case 'user': 
              default: return { color: '#3b82f6', glow: 'rgba(59,130,246,0.6)' };
            }
          }

          function showRipple(lat, lng, color) {
            const circle = L.circleMarker([lat, lng], {
              radius: 5,
              color: color,
              fillColor: color,
              fillOpacity: 0.5,
              weight: 2
            }).addTo(map);
            
            let startTime = null;
            function animateRipple(timestamp) {
              if (!startTime) startTime = timestamp;
              const progress = timestamp - startTime;
              const duration = 2000;
              
              if (progress < duration) {
                const currentRadius = 5 + (45 * (progress / duration));
                const currentOpacity = 0.5 * (1 - (progress / duration));
                circle.setRadius(currentRadius);
                circle.setStyle({ fillOpacity: currentOpacity, opacity: currentOpacity * 2 });
                requestAnimationFrame(animateRipple);
              } else {
                map.removeLayer(circle);
              }
            }
            requestAnimationFrame(animateRipple);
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
            } else if (data.type === 'SHOW_RIPPLE') {
              showRipple(data.lat, data.lng, data.color);
            }
          };

          document.addEventListener('message', handleMessage);
          window.addEventListener('message', handleMessage);
        </script>
      </body>
    </html>
  `;

  useEffect(() => {
    const script = `handleMessage({ data: JSON.stringify({ type: 'UPDATE_MARKERS', markers: ${JSON.stringify(markers)} }) }); true;`;
    webviewRef.current?.injectJavaScript(script);
  }, [markers]);

  useEffect(() => {
    const script = `handleMessage({ data: JSON.stringify({ type: 'SET_VIEW', lat: ${region.latitude}, lng: ${region.longitude} }) }); true;`;
    webviewRef.current?.injectJavaScript(script);
  }, [region.latitude, region.longitude]);

  useEffect(() => {
    if (currentLocation) {
      const script = `handleMessage({ data: JSON.stringify({ type: 'UPDATE_USER_LOCATION', lat: ${currentLocation.latitude}, lng: ${currentLocation.longitude} }) }); true;`;
      webviewRef.current?.injectJavaScript(script);
    }
  }, [currentLocation]);

  useEffect(() => {
    const script = `handleMessage({ data: JSON.stringify({ type: 'DRAW_ROUTE', coords: ${JSON.stringify(routeCoords || [])} }) }); true;`;
    webviewRef.current?.injectJavaScript(script);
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
                // Dynamic import for Alert to avoid module resolution issues
                const { Alert } = require('react-native');
                Alert.alert('GPS Unavailable', 'Please enable location in your emulator settings (Extended Controls > Location) to use this feature.');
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
