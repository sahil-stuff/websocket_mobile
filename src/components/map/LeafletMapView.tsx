import React, { useRef, useEffect, useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { useToast } from '../../context/ToastContext';

interface LeafletMapViewProps {
  region: { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
  currentLocation?: { latitude: number; longitude: number } | null;
  routeCoords?: [number, number][]; // [lat, lng][]
  markers: any[];
  onMarkerPress: (marker: any) => void;
  onLongPress?: (coordinate: { latitude: number; longitude: number }) => void;
  onRegionChangeComplete?: (region: { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number }) => void;
  isNavigating?: boolean;
  heading?: number;
  zoomTrigger?: number;
  zoomMode?: 'in' | 'out';
  centerTrigger?: number;
}

export const MOBILE_BASEMAP_CONFIG = {
  neutralBackground: '#09080f',
  primaryTileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  primaryAttribution: '&copy; OpenStreetMap contributors',
  fallbackTileUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  fallbackFilter: 'invert(1) saturate(0.15) brightness(0.75) contrast(0.90)',
  bridgeBatchIntervalMs: 200,
  markerLerpDurationMs: 350,
  teleportSnapMeters: 30,
  maxPulsingHalos: 8,
} as const;

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function interpolateMarkerPosition(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
  progress: number,
  snapThresholdMeters: number = MOBILE_BASEMAP_CONFIG.teleportSnapMeters
): { latitude: number; longitude: number; snapped: boolean } {
  const dist = haversineMeters(fromLat, fromLng, toLat, toLng);
  if (!Number.isFinite(dist) || dist > snapThresholdMeters) {
    return { latitude: toLat, longitude: toLng, snapped: true };
  }
  const t = Math.max(0, Math.min(1, progress));
  return {
    latitude: fromLat + (toLat - fromLat) * t,
    longitude: fromLng + (toLng - fromLng) * t,
    snapped: t >= 1,
  };
}

const cleanStr = (v: any) => (typeof v === 'string' ? v.replace(/[<>]/g, '') : undefined);

export function sanitizeMarkersForBridge(markers: any[]) {
  if (!Array.isArray(markers)) return [];
  return markers
    .filter((m) => m && typeof m.latitude === 'number' && typeof m.longitude === 'number' && Number.isFinite(m.latitude) && Number.isFinite(m.longitude))
    .map((m) => ({
      id: String(m.id ?? '').replace(/[<>]/g, ''),
      latitude: m.latitude,
      longitude: m.longitude,
      title: cleanStr(m.title),
      name: cleanStr(m.name),
      category: cleanStr(m.category),
      type: cleanStr(m.type),
      layerType: cleanStr(m.layerType),
      isApproximate: Boolean(m.isApproximate),
      coarseRadiusMeters: typeof m.coarseRadiusMeters === 'number' && Number.isFinite(m.coarseRadiusMeters) ? m.coarseRadiusMeters : undefined,
      raw: m.raw && typeof m.raw === 'object' ? {
        category: cleanStr(m.raw.category),
        type: cleanStr(m.raw.type),
        name: cleanStr(m.raw.name),
      } : undefined,
    }));
}

export function buildMarkerBridgePayload(markers: any[], epoch: number) {
  return {
    type: 'UPDATE_MARKERS' as const,
    epoch,
    markers: sanitizeMarkersForBridge(markers),
  };
}

export const LeafletMapView: React.FC<LeafletMapViewProps> = ({ 
  region, 
  currentLocation,
  routeCoords,
  markers, 
  onMarkerPress,
  onLongPress,
  onRegionChangeComplete,
  isNavigating = false,
  heading = 0,
  zoomTrigger,
  zoomMode = 'in',
  centerTrigger
}) => {
  const webviewRef = useRef<WebView>(null);
  const lastInjectedViewRef = useRef<{ lat: number; lng: number }>({ lat: region.latitude, lng: region.longitude });

  // Memoize HTML template string so native WebView mounts ONCE and never reloads the HTML document
  const html = useMemo(() => `
    <!DOCTYPE html>
    <html>
      <head>
        <meta http-equiv="Content-Security-Policy" content="default-src 'self' 'unsafe-inline' https://unpkg.com https://server.arcgisonline.com https://*.tile.openstreetmap.org https://tile.openstreetmap.org data: blob:; script-src 'unsafe-inline' https://unpkg.com; style-src 'unsafe-inline' https://unpkg.com; img-src https://server.arcgisonline.com https://*.tile.openstreetmap.org https://tile.openstreetmap.org data: blob:;" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="anonymous" />
        <link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css" integrity="sha384-pmjIAcz2bAn0xukfxADbZIb3t8oRT9Sv0rvO+BR5Csr6Dhqq+nZs59P0pPKQJkEV" crossorigin="anonymous" />
        <link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.Default.css" integrity="sha384-wgw+aLYNQ7dlhK47ZPK7FRACiq7ROZwgFNg0m04avm4CaXS+Z9Y7nMu8yNjBKYC+" crossorigin="anonymous" />
        <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin="anonymous"></script>
        <script src="https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js" integrity="sha384-eXVCORTRlv4FUUgS/xmOyr66XBVraen8ATNLMESp92FKXLAMiKkerixTiBvXriZr" crossorigin="anonymous"></script>
        <style>
          @keyframes astraEventPulse {
            0%, 100% { box-shadow: 0 0 0 0 rgba(236, 72, 153, 0.65); }
            50% { box-shadow: 0 0 0 10px rgba(236, 72, 153, 0); }
          }
          .astra-event-pulse {
            animation: astraEventPulse 1.8s ease-out infinite;
          }
          @media (prefers-reduced-motion: reduce) {
            .astra-event-pulse { animation: none !important; }
          }
          body { padding: 0; margin: 0; background: #09080f; overflow: hidden; }
          html, body { height: 100%; width: 100%; }
          #map-wrapper {
            height: 100%;
            width: 100%;
            perspective: 1000px;
            overflow: hidden;
            position: relative;
            background: #09080f;
          }
          /* Oversized 180% canvas for zero black background corners at any rotation angle */
          #map {
            position: absolute;
            height: 180%;
            width: 180%;
            top: -40%;
            left: -40%;
            transition: transform 0.3s cubic-bezier(0.25, 1, 0.5, 1);
            transform-origin: center center;
            will-change: transform;
            transform-style: preserve-3d;
            backface-visibility: hidden;
          }
          #map.is-dragging {
            transition: none !important;
          }
          #map.nav-mode {
            transform: rotateX(15deg) scale(1.03);
            transform-origin: 50% 80%;
          }
          .dark-mode-arcgis-tile {
            filter: brightness(0.70) contrast(1.40) saturate(0.85);
          }
          .dark-mode-fallback-tile {
            filter: ${MOBILE_BASEMAP_CONFIG.fallbackFilter};
          }
          .leaflet-control-attribution {
            position: fixed !important;
            bottom: 8px !important;
            left: 10px !important;
            right: auto !important;
            margin: 0 !important;
            padding: 2px 6px !important;
            border-radius: 6px !important;
            background: rgba(9, 8, 15, 0.72) !important;
            color: rgba(226, 232, 240, 0.78) !important;
            font-size: 10px !important;
            line-height: 1.3 !important;
            z-index: 700 !important;
            backdrop-filter: blur(4px);
          }
          .leaflet-control-attribution a {
            color: rgba(148, 163, 184, 0.9) !important;
            text-decoration: none !important;
          }
          /* Marker position is driven by rAF lerp; avoid CSS top/left/transform transitions that conflict with per-frame setLatLng */
          .leaflet-marker-pane .leaflet-marker-icon {
            will-change: transform;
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
          /* Organic Maps 3D Arrow Navigation Pointer */
          .organic-user-arrow {
            width: 38px;
            height: 38px;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .organic-user-arrow svg {
            filter: drop-shadow(0px 4px 8px rgba(0,0,0,0.7));
            transition: transform 0.3s ease-out;
          }
          #vignette {
            position: absolute;
            top: 0; left: 0; right: 0; bottom: 0;
            z-index: 10;
            pointer-events: none;
            background: radial-gradient(ellipse at center, transparent 75%, rgba(0,0,0,0.3) 100%);
          }
          /* North Compass Button */
          #compass-btn {
            position: absolute;
            top: 70px;
            right: 16px;
            z-index: 999;
            width: 42px;
            height: 42px;
            background: rgba(15, 23, 42, 0.9);
            border: 1px solid rgba(255, 255, 255, 0.2);
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            box-shadow: 0 4px 12px rgba(0,0,0,0.5);
            backdrop-filter: blur(8px);
            transition: opacity 0.3s ease, transform 0.3s ease;
            opacity: 0;
            pointer-events: none;
          }
          #compass-btn.visible {
            opacity: 1;
            pointer-events: auto;
          }
        </style>
      </head>
      <body>
        <div id="map-wrapper">
          <div id="compass-btn">
            <svg viewBox="0 0 36 36" width="28" height="28" id="compass-needle" style="transition: transform 0.4s ease-out;">
              <polygon points="18,4 23,18 18,14 13,18" fill="#ef4444" />
              <polygon points="18,32 23,18 18,22 13,18" fill="#94a3b8" />
            </svg>
          </div>
          <div id="map">
            <div id="vignette"></div>
          </div>
        </div>
        <script>
          const map = L.map('map', { 
            zoomControl: false,
            fadeAnimation: true,
            zoomAnimation: true,
            markerZoomAnimation: true
          }).setView([${region.latitude}, ${region.longitude}], 14);

          let mapBearing = 0;
          let isNavModeActive = false;

          function updateMapTransform() {
            const mapEl = document.getElementById('map');
            const compassEl = document.getElementById('compass-btn');
            const compassNeedle = document.getElementById('compass-needle');

            let transformStr = 'rotate(' + mapBearing + 'deg)';
            if (isNavModeActive) {
              transformStr = 'rotateX(15deg) scale(1.03) rotate(' + mapBearing + 'deg)';
            }
            mapEl.style.transform = transformStr;

            if (compassNeedle) {
              compassNeedle.style.transform = 'rotate(' + (-mapBearing) + 'deg)';
            }
            if (compassEl) {
              if (Math.abs(mapBearing) > 2) {
                compassEl.classList.add('visible');
              } else {
                compassEl.classList.remove('visible');
              }
            }
          }

          function resetNorth() {
            mapBearing = 0;
            const mapEl = document.getElementById('map');
            if (mapEl) {
              mapEl.classList.remove('is-dragging');
            }
            updateMapTransform();
          }

          document.getElementById('compass-btn').addEventListener('click', function(e) {
            e.stopPropagation();
            resetNorth();
          });

          // Smooth 60fps 2-Finger Touch Rotation Gestures
          let initialTouchAngle = 0;
          let initialBearing = 0;
          let isRotating = false;
          let rAFId = null;

          const mapEl = document.getElementById('map');
          const mapContainer = map.getContainer();

          mapContainer.addEventListener('touchstart', function(e) {
            if (e.touches.length === 2) {
              isRotating = true;
              mapEl.classList.add('is-dragging');

              const dx = e.touches[1].clientX - e.touches[0].clientX;
              const dy = e.touches[1].clientY - e.touches[0].clientY;
              initialTouchAngle = Math.atan2(dy, dx) * (180 / Math.PI);
              initialBearing = mapBearing;
            }
          }, { passive: true });

          mapContainer.addEventListener('touchmove', function(e) {
            if (isRotating && e.touches.length === 2) {
              const dx = e.touches[1].clientX - e.touches[0].clientX;
              const dy = e.touches[1].clientY - e.touches[0].clientY;
              const currentAngle = Math.atan2(dy, dx) * (180 / Math.PI);
              const delta = currentAngle - initialTouchAngle;
              mapBearing = (initialBearing + delta) % 360;
              if (!rAFId) {
                rAFId = requestAnimationFrame(() => {
                  updateMapTransform();
                  rAFId = null;
                });
              }
            }
          }, { passive: true });

          mapContainer.addEventListener('touchend', function(e) {
            if (isRotating && e.touches.length < 2) {
              isRotating = false;
              mapEl.classList.remove('is-dragging');
              setTimeout(function() { map.invalidateSize(); }, 50);
            }
          }, { passive: true });

          mapContainer.addEventListener('touchcancel', function(e) {
            if (isRotating) {
              isRotating = false;
              mapEl.classList.remove('is-dragging');
            }
          }, { passive: true });
          
          // Create custom Z-Index Panes for Route and User Marker
          map.createPane('routePane');
          map.getPane('routePane').style.zIndex = 450;

          map.createPane('userPane');
          map.getPane('userPane').style.zIndex = 900;

          // High-performance Viewport Canvas Heatmap overlay element
          const mapWrapperEl = document.getElementById('map-wrapper');
          const heatmapCanvas = document.createElement('canvas');
          heatmapCanvas.id = 'viewport-heatmap-canvas';
          heatmapCanvas.style.position = 'absolute';
          heatmapCanvas.style.top = '0';
          heatmapCanvas.style.left = '0';
          heatmapCanvas.style.width = '100%';
          heatmapCanvas.style.height = '100%';
          heatmapCanvas.style.zIndex = '300';
          heatmapCanvas.style.pointerEvents = 'none';
          if (mapWrapperEl) {
            mapWrapperEl.appendChild(heatmapCanvas);
          } else {
            document.body.appendChild(heatmapCanvas);
          }

          let cachedMarkersData = [];

          function resizeHeatmapCanvas() {
            const container = document.getElementById('map-wrapper') || document.body;
            const w = container.clientWidth || window.innerWidth || 360;
            const h = container.clientHeight || window.innerHeight || 640;
            if (heatmapCanvas.width !== w || heatmapCanvas.height !== h) {
              heatmapCanvas.width = w;
              heatmapCanvas.height = h;
            }
          }
          setTimeout(resizeHeatmapCanvas, 200);

          // Category Specific Color Stop Gradients (Soft Opacity Falloffs to prevent solid white glare)
          const categoryColorStops = {
            event: ['rgba(34, 197, 94, 0.28)', 'rgba(34, 197, 94, 0.10)', 'rgba(34, 197, 94, 0)'],
            events: ['rgba(34, 197, 94, 0.28)', 'rgba(34, 197, 94, 0.10)', 'rgba(34, 197, 94, 0)'],
            business: ['rgba(245, 158, 11, 0.28)', 'rgba(245, 158, 11, 0.10)', 'rgba(245, 158, 11, 0)'],
            businesses: ['rgba(245, 158, 11, 0.28)', 'rgba(245, 158, 11, 0.10)', 'rgba(245, 158, 11, 0)'],
            place: ['rgba(245, 158, 11, 0.28)', 'rgba(245, 158, 11, 0.10)', 'rgba(245, 158, 11, 0)'],
            places: ['rgba(245, 158, 11, 0.28)', 'rgba(245, 158, 11, 0.10)', 'rgba(245, 158, 11, 0)'],
            dating: ['rgba(236, 72, 153, 0.28)', 'rgba(236, 72, 153, 0.10)', 'rgba(236, 72, 153, 0)'],
            user: ['rgba(56, 189, 248, 0.28)', 'rgba(56, 189, 248, 0.10)', 'rgba(56, 189, 248, 0)'],
            users: ['rgba(56, 189, 248, 0.28)', 'rgba(56, 189, 248, 0.10)', 'rgba(56, 189, 248, 0)']
          };

          function renderCategoryHeatmap() {
            resizeHeatmapCanvas();
            const ctx = heatmapCanvas.getContext('2d');
            ctx.clearRect(0, 0, heatmapCanvas.width, heatmapCanvas.height);

            const zoom = map.getZoom();

            // Continuous Zoom Scale Transition:
            // - Zoom < 14: Macro / Metro Level -> 100% Heatmap intensity, markers hidden
            // - Zoom 14 to 16: District Transition Zone -> Smooth continuous cross-fade
            // - Zoom >= 16: Street / Venue Level -> Heatmap hidden, 100% crisp discrete emoji pins
            const isMacroZoom = zoom < 14;
            const isStreetZoom = zoom >= 16;
            const isTransition = zoom >= 14 && zoom < 16;

            let heatmapOpacity = 0;
            if (isMacroZoom) {
              heatmapOpacity = 0.85;
            } else if (isTransition) {
              heatmapOpacity = 0.85 * (1 - (zoom - 14) / 2);
            } else {
              heatmapOpacity = 0;
            }

            heatmapCanvas.style.display = heatmapOpacity > 0.02 ? 'block' : 'none';
            heatmapCanvas.style.opacity = String(heatmapOpacity);

            if (typeof clusterGroup !== 'undefined') {
              if (isMacroZoom && map.hasLayer(clusterGroup)) {
                map.removeLayer(clusterGroup);
              } else if (!isMacroZoom && !map.hasLayer(clusterGroup)) {
                map.addLayer(clusterGroup);
              }
            }

            // Toggle and interpolate individual DOM marker visibility cleanly
            Object.keys(currentMarkers).forEach(id => {
              const markerObj = currentMarkers[id];
              const el = markerObj ? markerObj.getElement() : null;
              if (el) {
                if (isMacroZoom) {
                  el.style.display = 'none';
                } else if (isTransition) {
                  el.style.display = 'flex';
                  const markerAlpha = Math.min(1, Math.max(0.2, (zoom - 14) / 1.6));
                  el.style.opacity = String(markerAlpha);
                } else {
                  el.style.display = 'flex';
                  el.style.opacity = '1';
                }
              }
            });

            if (heatmapOpacity <= 0.02 || !cachedMarkersData || cachedMarkersData.length === 0) return;

            ctx.save();
            ctx.globalAlpha = heatmapOpacity;
            ctx.globalCompositeOperation = 'lighter';

            cachedMarkersData.forEach(m => {
              if (m.latitude === undefined || m.longitude === undefined) return;
              const pt = map.latLngToContainerPoint([m.latitude, m.longitude]);
              if (pt.x < -100 || pt.x > heatmapCanvas.width + 100 || pt.y < -100 || pt.y > heatmapCanvas.height + 100) {
                return;
              }

              const typeKey = String(m.type || 'user').toLowerCase();
              const colors = categoryColorStops[typeKey] || categoryColorStops.user;
              const radius = Math.min(65, Math.max(24, 75 / Math.max(1, zoom - 7)));

              const grad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, radius);
              grad.addColorStop(0, colors[0]);
              grad.addColorStop(0.45, colors[1]);
              grad.addColorStop(1, colors[2]);

              ctx.fillStyle = grad;
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
              ctx.fill();
            });

            ctx.restore();
          }

          // Native map tap listener to open closest marker modal without blocking gesture touches
          map.on('click', function(e) {
            const clickPt = map.latLngToContainerPoint(e.latlng);
            const clickX = clickPt.x;
            const clickY = clickPt.y;

            let closest = null;
            let minDistance = 50; // px threshold

            cachedMarkersData.forEach(m => {
              if (m.latitude === undefined || m.longitude === undefined) return;
              const pt = map.latLngToContainerPoint([m.latitude, m.longitude]);
              const dist = Math.hypot(pt.x - clickX, pt.y - clickY);
              if (dist < minDistance) {
                minDistance = dist;
                closest = m;
              }
            });

            if (closest) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MARKER_PRESS', id: closest.id }));
            }
          });

          map.on('move moveend zoom zoomend resize', function() {
            renderCategoryHeatmap();
          });

          // P3.05 Basemap Parity: Keyless OSM with calibrated ASTRA dark CSS filter for crisp roads & labels + ArcGIS fallback
          const primaryTile = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            keepBuffer: 4,
            updateWhenIdle: true,
            updateWhenZooming: false,
            className: 'dark-mode-fallback-tile',
            attribution: '&copy; OpenStreetMap contributors'
          });

          // Secondary Fallback: ArcGIS Dark Gray Base (no API key)
          const fallbackTile = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
            maxZoom: 16,
            keepBuffer: 4,
            updateWhenIdle: true,
            updateWhenZooming: false,
            className: 'dark-mode-arcgis-tile',
            attribution: '&copy; Esri, HERE, Garmin, OpenStreetMap contributors'
          });

          let fallbackActivated = false;
          primaryTile.on('tileerror', function() {
            if (!fallbackActivated) {
              fallbackActivated = true;
              map.removeLayer(primaryTile);
              fallbackTile.addTo(map);
            }
          });

          primaryTile.addTo(map);
          if (map.attributionControl && typeof map.attributionControl.getContainer === 'function') {
            const attrEl = map.attributionControl.getContainer();
            if (attrEl && mapWrapperEl && attrEl.parentNode !== mapWrapperEl) {
              mapWrapperEl.appendChild(attrEl);
            }
          }

          const currentMarkers = Object.create(null);
          let userLocationMarker = null;
          let userArrowSvgEl = null;
          let routePolyline = null;
          let routeGlowPolyline = null;
          let routeOutlinePolyline = null;

          // Track manual user interaction state to suppress automated SET_VIEW overrides during pan/drag
          let isUserInteracting = false;
          let userInteractionTimeout = null;

          map.on('movestart dragstart zoomstart', function() {
            isUserInteracting = true;
            if (userInteractionTimeout) clearTimeout(userInteractionTimeout);
          });

          map.on('moveend dragend zoomend', function() {
            if (userInteractionTimeout) clearTimeout(userInteractionTimeout);
            userInteractionTimeout = setTimeout(function() {
              isUserInteracting = false;
            }, 350);
          });

          const clusterGroup = typeof L.markerClusterGroup === 'function'
            ? L.markerClusterGroup({
                spiderfyOnMaxZoom: true,
                maxClusterRadius: 48,
                showCoverageOnHover: false,
                spiderfyDistanceMultiplier: 1.4
              })
            : L.layerGroup();
          clusterGroup.addTo(map);

          const markerAnimations = Object.create(null);
          const pulsingEventIds = new Set();
          let markerAnimRafId = null;

          function webHaversineMeters(lat1, lng1, lat2, lng2) {
            const R = 6371000;
            const dLat = (lat2 - lat1) * Math.PI / 180;
            const dLng = (lng2 - lng1) * Math.PI / 180;
            const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLng / 2) * Math.sin(dLng / 2);
            return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
          }

          function stepMarkerAnimations(now) {
            if (document.hidden) {
              Object.keys(markerAnimations).forEach(id => {
                const anim = markerAnimations[id];
                if (currentMarkers[id]) {
                  currentMarkers[id].setLatLng([anim.toLat, anim.toLng]);
                }
                delete markerAnimations[id];
              });
              markerAnimRafId = null;
              return;
            }

            let hasActive = false;
            Object.keys(markerAnimations).forEach(id => {
              const anim = markerAnimations[id];
              const marker = currentMarkers[id];
              if (!marker) {
                delete markerAnimations[id];
                return;
              }
              const elapsed = now - anim.startTime;
              const t = Math.min(1, Math.max(0, elapsed / anim.duration));
              const lat = anim.fromLat + (anim.toLat - anim.fromLat) * t;
              const lng = anim.fromLng + (anim.toLng - anim.fromLng) * t;
              marker.setLatLng([lat, lng]);
              if (t >= 1) {
                delete markerAnimations[id];
                if (typeof clusterGroup.refreshClusters === 'function') {
                  clusterGroup.refreshClusters(marker);
                }
              } else {
                hasActive = true;
              }
            });

            if (hasActive) {
              markerAnimRafId = requestAnimationFrame(stepMarkerAnimations);
            } else {
              markerAnimRafId = null;
            }
          }

          function startMarkerAnimLoop() {
            if (!markerAnimRafId && !document.hidden) {
              markerAnimRafId = requestAnimationFrame(stepMarkerAnimations);
            }
          }

          document.addEventListener('visibilitychange', () => {
            if (document.hidden && markerAnimRafId) {
              cancelAnimationFrame(markerAnimRafId);
              markerAnimRafId = null;
              Object.keys(markerAnimations).forEach(id => {
                const anim = markerAnimations[id];
                if (currentMarkers[id]) currentMarkers[id].setLatLng([anim.toLat, anim.toLng]);
                delete markerAnimations[id];
              });
            }
          });

          function updateMarkers(markers) {
            if (!Array.isArray(markers)) return;
            cachedMarkersData = markers;

            const newMarkerIds = new Set(markers.map(m => m.id));
            Object.keys(currentMarkers).forEach(id => {
              if (!newMarkerIds.has(id)) {
                delete markerAnimations[id];
                pulsingEventIds.delete(id);
                clusterGroup.removeLayer(currentMarkers[id]);
                delete currentMarkers[id];
              }
            });

            markers.forEach(m => {
              if (currentMarkers[m.id]) {
                const cur = currentMarkers[m.id].getLatLng();
                const dist = webHaversineMeters(cur.lat, cur.lng, m.latitude, m.longitude);
                if (document.hidden || !Number.isFinite(dist) || dist > ${MOBILE_BASEMAP_CONFIG.teleportSnapMeters}) {
                  delete markerAnimations[m.id];
                  currentMarkers[m.id].setLatLng([m.latitude, m.longitude]);
                  if (typeof clusterGroup.refreshClusters === 'function') {
                    clusterGroup.refreshClusters(currentMarkers[m.id]);
                  }
                } else if (dist > 0.05) {
                  markerAnimations[m.id] = {
                    fromLat: cur.lat,
                    fromLng: cur.lng,
                    toLat: m.latitude,
                    toLng: m.longitude,
                    startTime: performance.now(),
                    duration: ${MOBILE_BASEMAP_CONFIG.markerLerpDurationMs}
                  };
                  startMarkerAnimLoop();
                }
              } else {
                const visual = getMarkerVisual(m);
                const approxStyle = m.isApproximate ? 'border-style: dashed; opacity: 0.85;' : '';
                const isEvent = m.type === 'event' || m.type === 'events' || m.layerType === 'event';
                const shouldPulse = isEvent && pulsingEventIds.size < ${MOBILE_BASEMAP_CONFIG.maxPulsingHalos};
                const pulseClass = shouldPulse ? ' astra-event-pulse' : '';
                if (shouldPulse) pulsingEventIds.add(m.id);

                const htmlStr = '<div class="custom-emoji-pin' + pulseClass + '" style="background-color: ' + visual.color + '; box-shadow: 0 4px 14px ' + visual.glow + '; width: 38px; height: 38px; border-radius: 50%; border: 2px solid #ffffff; ' + approxStyle + ' display: flex; align-items: center; justify-content: center; font-size: 18px; line-height: 1; user-select: none; transition: transform 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275);">' + visual.emoji + '</div>';

                const icon = L.divIcon({ html: htmlStr, className: 'custom-leaflet-marker', iconSize: [38, 38], iconAnchor: [19, 19] });
                const marker = L.marker([m.latitude, m.longitude], { icon });
                marker.on('click', () => {
                  window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MARKER_PRESS', id: m.id }));
                });
                clusterGroup.addLayer(marker);
                currentMarkers[m.id] = marker;
              }
            });

            renderCategoryHeatmap();
          }

          function updateUserLocation(lat, lng, headingAngle) {
            const parsedHeading = Number(headingAngle);
            const angle = Number.isFinite(parsedHeading) ? parsedHeading : 0;

            if (!userLocationMarker) {
              const arrowContainer = document.createElement('div');
              arrowContainer.className = 'organic-user-arrow';
              arrowContainer.innerHTML = \`
                <svg id="user-arrow-svg" viewBox="0 0 36 36" width="36" height="36" style="transform: rotate(\${angle}deg);">
                  <defs>
                    <linearGradient id="arrowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stop-color="#38bdf8" />
                      <stop offset="100%" stop-color="#0284c7" />
                    </linearGradient>
                  </defs>
                  <path d="M18 3 L31 31 L18 24 L5 31 Z" fill="url(#arrowGrad)" stroke="#ffffff" stroke-width="2" />
                </svg>
              \`;
              const icon = L.divIcon({ html: arrowContainer.outerHTML, className: '', iconSize: [36, 36], iconAnchor: [18, 18] });
              userLocationMarker = L.marker([lat, lng], { icon, pane: 'userPane', zIndexOffset: 99999 }).addTo(map);
            } else {
              userLocationMarker.setLatLng([lat, lng]);
              if (!userArrowSvgEl) {
                userArrowSvgEl = document.getElementById('user-arrow-svg');
              }
              if (userArrowSvgEl) {
                userArrowSvgEl.style.transform = 'rotate(' + angle + 'deg)';
              }
            }

            if (isNavModeActive && !isUserInteracting) {
              map.panTo([lat, lng], { animate: true, duration: 0.5 });
            }
          }

          function drawRoute(coords) {
            if (routePolyline) map.removeLayer(routePolyline);
            if (routeGlowPolyline) map.removeLayer(routeGlowPolyline);
            if (routeOutlinePolyline) map.removeLayer(routeOutlinePolyline);
            
            if (coords && coords.length > 0) {
              routeOutlinePolyline = L.polyline(coords, { color: '#090d16', weight: 12, opacity: 0.95, pane: 'routePane' }).addTo(map);
              routeGlowPolyline = L.polyline(coords, { color: '#0284c7', weight: 8, opacity: 0.95, pane: 'routePane' }).addTo(map);
              routePolyline = L.polyline(coords, { color: '#38bdf8', weight: 4, opacity: 0.9, dashArray: '10, 15', pane: 'routePane' }).addTo(map);

              const group = L.featureGroup([routeOutlinePolyline, routeGlowPolyline, routePolyline]);
              try {
                map.fitBounds(group.getBounds(), { padding: [50, 50] });
              } catch(e) {}
            }
          }

          function setNavMode(isNav) {
            isNavModeActive = isNav;
            updateMapTransform();
          }

          const CATEGORY_EMOJIS = {
            meeting: { emoji: '🤝', color: '#6366f1', glow: 'rgba(99, 102, 241, 0.5)' },
            room: { emoji: '🤝', color: '#6366f1', glow: 'rgba(99, 102, 241, 0.5)' },
            studio: { emoji: '🎨', color: '#a855f7', glow: 'rgba(168, 85, 247, 0.5)' },
            loft: { emoji: '🎨', color: '#a855f7', glow: 'rgba(168, 85, 247, 0.5)' },
            bike: { emoji: '🚲', color: '#10b981', glow: 'rgba(16, 185, 129, 0.5)' },
            rental: { emoji: '🚲', color: '#10b981', glow: 'rgba(16, 185, 129, 0.5)' },
            helipad: { emoji: '🚲', color: '#10b981', glow: 'rgba(16, 185, 129, 0.5)' },
            office: { emoji: '🏢', color: '#0284c7', glow: 'rgba(2, 132, 199, 0.5)' },
            coworking: { emoji: '💻', color: '#3b82f6', glow: 'rgba(59, 130, 246, 0.5)' },
            music: { emoji: '🎵', color: '#8b5cf6', glow: 'rgba(139, 92, 246, 0.5)' },
            concert: { emoji: '🎵', color: '#8b5cf6', glow: 'rgba(139, 92, 246, 0.5)' },
            social: { emoji: '🎉', color: '#ec4899', glow: 'rgba(236, 72, 153, 0.5)' },
            party: { emoji: '🍻', color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.5)' },
            nightlife: { emoji: '🍻', color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.5)' },
            bar: { emoji: '🍻', color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.5)' },
            club: { emoji: '🍻', color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.5)' },
            tech: { emoji: '💻', color: '#3b82f6', glow: 'rgba(59, 130, 246, 0.5)' },
            conference: { emoji: '💻', color: '#3b82f6', glow: 'rgba(59, 130, 246, 0.5)' },
            sports: { emoji: '⚽', color: '#10b981', glow: 'rgba(16, 185, 129, 0.5)' },
            sport: { emoji: '⚽', color: '#10b981', glow: 'rgba(16, 185, 129, 0.5)' },
            fitness: { emoji: '🏋️', color: '#10b981', glow: 'rgba(16, 185, 129, 0.5)' },
            food: { emoji: '🍔', color: '#ef4444', glow: 'rgba(239, 68, 68, 0.5)' },
            dining: { emoji: '🍔', color: '#ef4444', glow: 'rgba(239, 68, 68, 0.5)' },
            restaurant: { emoji: '🍔', color: '#ef4444', glow: 'rgba(239, 68, 68, 0.5)' },
            cafe: { emoji: '☕', color: '#d97706', glow: 'rgba(217, 119, 6, 0.5)' },
            coffee: { emoji: '☕', color: '#d97706', glow: 'rgba(217, 119, 6, 0.5)' },
            bakery: { emoji: '🥐', color: '#d97706', glow: 'rgba(217, 119, 6, 0.5)' },
            art: { emoji: '🎨', color: '#a855f7', glow: 'rgba(168, 85, 247, 0.5)' },
            museum: { emoji: '🏛️', color: '#a855f7', glow: 'rgba(168, 85, 247, 0.5)' },
            retail: { emoji: '🛍️', color: '#06b6d4', glow: 'rgba(6, 182, 212, 0.5)' },
            shop: { emoji: '🛍️', color: '#06b6d4', glow: 'rgba(6, 182, 212, 0.5)' },
            store: { emoji: '🏪', color: '#06b6d4', glow: 'rgba(6, 182, 212, 0.5)' },
            shopping: { emoji: '🛍️', color: '#06b6d4', glow: 'rgba(6, 182, 212, 0.5)' },
            market: { emoji: '🏪', color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.5)' },
            marketplace: { emoji: '🏪', color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.5)' },
            business: { emoji: '🏪', color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.5)' },
            businesses: { emoji: '🏪', color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.5)' },
            place: { emoji: '🏪', color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.5)' },
            places: { emoji: '🏪', color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.5)' },
            spa: { emoji: '💆', color: '#14b8a6', glow: 'rgba(20, 184, 166, 0.5)' },
            salon: { emoji: '💇', color: '#14b8a6', glow: 'rgba(20, 184, 166, 0.5)' },
            hotel: { emoji: '🏨', color: '#6366f1', glow: 'rgba(99, 102, 241, 0.5)' },
            service: { emoji: '🔧', color: '#64748b', glow: 'rgba(100, 116, 139, 0.5)' },
            event: { emoji: '🎉', color: '#22c55e', glow: 'rgba(34, 197, 94, 0.5)' },
            events: { emoji: '🎉', color: '#22c55e', glow: 'rgba(34, 197, 94, 0.5)' },
            dating: { emoji: '💖', color: '#ec4899', glow: 'rgba(236, 72, 153, 0.5)' },
            user: { emoji: '👤', color: '#3b82f6', glow: 'rgba(59, 130, 246, 0.5)' },
            users: { emoji: '👤', color: '#3b82f6', glow: 'rgba(59, 130, 246, 0.5)' },
            default: { emoji: '📍', color: '#3b82f6', glow: 'rgba(59, 130, 246, 0.5)' }
          };

          function getMarkerVisual(marker) {
            const cat = String(marker.category || (marker.raw && marker.raw.category) || '').toLowerCase();
            const type = String(marker.type || marker.layerType || (marker.raw && marker.raw.type) || '').toLowerCase();
            const title = String(marker.title || (marker.raw && marker.raw.name) || '').toLowerCase();

            if (cat && CATEGORY_EMOJIS[cat]) return CATEGORY_EMOJIS[cat];
            for (const key of Object.keys(CATEGORY_EMOJIS)) {
              if (cat && cat.includes(key)) return CATEGORY_EMOJIS[key];
            }

            if (type && CATEGORY_EMOJIS[type]) return CATEGORY_EMOJIS[type];
            for (const key of Object.keys(CATEGORY_EMOJIS)) {
              if (type && type.includes(key)) return CATEGORY_EMOJIS[key];
            }

            for (const key of ['music', 'concert', 'tech', 'gym', 'fitness', 'sports', 'food', 'restaurant', 'cafe', 'coffee', 'bakery', 'art', 'jewelry', 'market', 'store', 'shop']) {
              if (title.includes(key)) {
                const targetKey = (key === 'jewelry' || key === 'store') ? 'shop' : key;
                if (CATEGORY_EMOJIS[targetKey]) return CATEGORY_EMOJIS[targetKey];
              }
            }

            return CATEGORY_EMOJIS.default;
          }

          function getMarkerStyle(type) {
            const visual = CATEGORY_EMOJIS[String(type || '').toLowerCase()] || CATEGORY_EMOJIS.default;
            return { color: visual.color, glow: visual.glow };
          }

          map.on('contextmenu', function(e) {
            window.ReactNativeWebView.postMessage(JSON.stringify({ 
              type: 'LONG_PRESS', 
              lat: e.latlng.lat, 
              lng: e.latlng.lng 
            }));
          });

          let perfActive = false;
          let perfRafId = null;
          let perfLastTs = 0;
          let perfDeltas = [];
          let tileLoadCount = 0;
          let tileErrorCount = 0;

          if (typeof primaryTile !== 'undefined' && typeof primaryTile.on === 'function') {
            primaryTile.on('tileload', function() { tileLoadCount += 1; });
            primaryTile.on('tileerror', function() { tileErrorCount += 1; });
          }
          if (typeof fallbackTile !== 'undefined' && typeof fallbackTile.on === 'function') {
            fallbackTile.on('tileload', function() { tileLoadCount += 1; });
            fallbackTile.on('tileerror', function() { tileErrorCount += 1; });
          }

          const samplePerfFrame = function(now) {
            if (!perfActive) return;
            if (perfLastTs > 0) {
              perfDeltas.push(now - perfLastTs);
            }
            perfLastTs = now;
            perfRafId = requestAnimationFrame(samplePerfFrame);
          };

          map.on('movestart zoomstart', function() {
            perfActive = true;
            perfLastTs = 0;
            perfDeltas = [];
            if (perfRafId) cancelAnimationFrame(perfRafId);
            perfRafId = requestAnimationFrame(samplePerfFrame);
          });

          const stopPerfSampling = function() {
            perfActive = false;
            if (perfRafId) {
              cancelAnimationFrame(perfRafId);
              perfRafId = null;
            }
          };

          map.on('zoomend', stopPerfSampling);

          map.on('moveend', function() {
            stopPerfSampling();
            const center = map.getCenter();
            const bounds = map.getBounds();
            const latDelta = Math.abs(bounds.getNorth() - bounds.getSouth());
            const lngDelta = Math.abs(bounds.getEast() - bounds.getWest());
            let perfPayload = null;
            if (perfDeltas.length > 0) {
              const sorted = perfDeltas.slice().sort(function(a, b) { return a - b; });
              const p50 = sorted[Math.floor(sorted.length * 0.5)] || 0;
              const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] || 0;
              perfPayload = {
                frames: sorted.length,
                p50Ms: Number(p50.toFixed(2)),
                p95Ms: Number(p95.toFixed(2)),
                tilesLoaded: tileLoadCount,
                tileErrors: tileErrorCount
              };
            }
            window.ReactNativeWebView.postMessage(JSON.stringify({
              type: 'REGION_CHANGE',
              latitude: center.lat,
              longitude: center.lng,
              latitudeDelta: latDelta,
              longitudeDelta: lngDelta,
              perf: perfPayload
            }));
          });

          let lastAppliedMarkerEpoch = 0;
          const handleMessage = function(event) {
            const data = JSON.parse(event.data);
            if (data.type === 'UPDATE_MARKERS') {
              if (typeof data.epoch === 'number') {
                if (data.epoch < lastAppliedMarkerEpoch) return;
                lastAppliedMarkerEpoch = data.epoch;
              }
              updateMarkers(data.markers);
            } else if (data.type === 'SET_VIEW') {
              if (!isUserInteracting) {
                resetNorth();
                if (data.lat && data.lng) {
                  map.setView([data.lat, data.lng], data.zoom || (isNavModeActive ? 16 : map.getZoom()), { animate: true, duration: 0.5 });
                }
              }
            } else if (data.type === 'CENTER_CURRENT_LOCATION') {
              resetNorth();
              if (data.lat && data.lng) {
                map.setView([data.lat, data.lng], data.zoom || (isNavModeActive ? 16 : map.getZoom()), { animate: true, duration: 0.5 });
              }
            } else if (data.type === 'UPDATE_USER_LOCATION') {
              updateUserLocation(data.lat, data.lng, data.heading);
            } else if (data.type === 'DRAW_ROUTE') {
              drawRoute(data.coords);
            } else if (data.type === 'SET_NAV_MODE') {
              setNavMode(data.isNavigating);
            } else if (data.type === 'ZOOM_IN') {
              map.zoomIn(1, { animate: true });
            } else if (data.type === 'ZOOM_OUT') {
              map.zoomOut(1, { animate: true });
            }
          };

          window.addEventListener('message', handleMessage);
        </script>
      </body>
    </html>
  `, []);

  // Memoize source object so WebView receives the exact same reference on every React re-render
  const webViewSource = useMemo(() => ({ html }), [html]);

  const lastMarkersFingerprint = useRef<string>('');
  const isLoadedRef = useRef<boolean>(false);
  const hasCenteredFirstGpsRef = useRef<boolean>(false);
  const lastMarkerBridgeFlushRef = useRef<number>(0);
  const markerBridgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markerBridgeEpochRef = useRef<number>(1);

  useEffect(() => {
    if (!markers || !isLoadedRef.current) return;
    const fingerprint = markers.map(m => `${m.id}:${m.latitude}:${m.longitude}:${m.title}:${Boolean(m.isApproximate)}:${m.category || m.type || ''}`).join('|');
    if (fingerprint === lastMarkersFingerprint.current) return;
    lastMarkersFingerprint.current = fingerprint;

    const flushMarkers = () => {
      lastMarkerBridgeFlushRef.current = Date.now();
      markerBridgeEpochRef.current += 1;
      const epoch = markerBridgeEpochRef.current;
      const payload = buildMarkerBridgePayload(markers, epoch);
      const script = `handleMessage({ data: JSON.stringify(${JSON.stringify(payload)}) }); true;`;
      webviewRef.current?.injectJavaScript(script);
    };

    // ASTRA P2.05: <= 5Hz (200ms) WebView native bridge batching
    const elapsed = Date.now() - lastMarkerBridgeFlushRef.current;
    if (markerBridgeTimerRef.current) {
      clearTimeout(markerBridgeTimerRef.current);
      markerBridgeTimerRef.current = null;
    }
    if (elapsed >= 200) {
      flushMarkers();
    } else {
      markerBridgeTimerRef.current = setTimeout(flushMarkers, 200 - elapsed);
    }

    return () => {
      if (markerBridgeTimerRef.current) {
        clearTimeout(markerBridgeTimerRef.current);
        markerBridgeTimerRef.current = null;
      }
    };
  }, [markers]);

  useEffect(() => {
    // Only inject SET_VIEW if center moved by more than ~50m (0.0005 deg) from last injected center
    const latDiff = Math.abs(region.latitude - lastInjectedViewRef.current.lat);
    const lngDiff = Math.abs(region.longitude - lastInjectedViewRef.current.lng);

    if (latDiff > 0.0005 || lngDiff > 0.0005) {
      lastInjectedViewRef.current = { lat: region.latitude, lng: region.longitude };
      const script = `handleMessage({ data: JSON.stringify({ type: 'SET_VIEW', lat: ${region.latitude}, lng: ${region.longitude} }) }); true;`;
      webviewRef.current?.injectJavaScript(script);
    }
  }, [region.latitude, region.longitude]);

  useEffect(() => {
    if (centerTrigger && currentLocation) {
      lastInjectedViewRef.current = { lat: currentLocation.latitude, lng: currentLocation.longitude };
      const script = `handleMessage({ data: JSON.stringify({ type: 'CENTER_CURRENT_LOCATION', lat: ${currentLocation.latitude}, lng: ${currentLocation.longitude} }) }); true;`;
      webviewRef.current?.injectJavaScript(script);
    }
  }, [centerTrigger, currentLocation]);

  useEffect(() => {
    if (currentLocation && isLoadedRef.current) {
      const script = `handleMessage({ data: JSON.stringify({ type: 'UPDATE_USER_LOCATION', lat: ${currentLocation.latitude}, lng: ${currentLocation.longitude}, heading: ${heading} }) }); true;`;
      webviewRef.current?.injectJavaScript(script);

      if (!hasCenteredFirstGpsRef.current) {
        hasCenteredFirstGpsRef.current = true;
        const centerScript = `handleMessage({ data: JSON.stringify({ type: 'CENTER_CURRENT_LOCATION', lat: ${currentLocation.latitude}, lng: ${currentLocation.longitude} }) }); true;`;
        webviewRef.current?.injectJavaScript(centerScript);
      }
    }
  }, [currentLocation, heading]);

  useEffect(() => {
    const script = `handleMessage({ data: JSON.stringify({ type: 'DRAW_ROUTE', coords: ${JSON.stringify(routeCoords || [])} }) }); true;`;
    webviewRef.current?.injectJavaScript(script);
  }, [routeCoords]);

  useEffect(() => {
    const script = `handleMessage({ data: JSON.stringify({ type: 'SET_NAV_MODE', isNavigating: ${isNavigating} }) }); true;`;
    webviewRef.current?.injectJavaScript(script);
  }, [isNavigating]);

  useEffect(() => {
    if (zoomTrigger) {
      const type = zoomMode === 'out' ? 'ZOOM_OUT' : 'ZOOM_IN';
      const script = `handleMessage({ data: JSON.stringify({ type: '${type}' }) }); true;`;
      webviewRef.current?.injectJavaScript(script);
    }
  }, [zoomTrigger, zoomMode]);

  const handleLoadEnd = () => {
    isLoadedRef.current = true;
    lastMarkersFingerprint.current = '';
    if (markers && markers.length > 0) {
      const payload = buildMarkerBridgePayload(markers, markerBridgeEpochRef.current);
      webviewRef.current?.injectJavaScript(`handleMessage({ data: JSON.stringify(${JSON.stringify(payload)}) }); true;`);
    }
    if (currentLocation) {
      hasCenteredFirstGpsRef.current = true;
      webviewRef.current?.injectJavaScript(`handleMessage({ data: JSON.stringify({ type: 'UPDATE_USER_LOCATION', lat: ${currentLocation.latitude}, lng: ${currentLocation.longitude}, heading: ${heading} }) }); true;`);
      webviewRef.current?.injectJavaScript(`handleMessage({ data: JSON.stringify({ type: 'CENTER_CURRENT_LOCATION', lat: ${currentLocation.latitude}, lng: ${currentLocation.longitude} }) }); true;`);
    }
    if (routeCoords && routeCoords.length > 0) {
      webviewRef.current?.injectJavaScript(`handleMessage({ data: JSON.stringify({ type: 'DRAW_ROUTE', coords: ${JSON.stringify(routeCoords)} }) }); true;`);
    }
    if (isNavigating) {
      webviewRef.current?.injectJavaScript(`handleMessage({ data: JSON.stringify({ type: 'SET_NAV_MODE', isNavigating: true }) }); true;`);
    }
  };

  return (
    <View style={StyleSheet.absoluteFillObject}>
      <WebView
        ref={webviewRef}
        source={webViewSource}
        style={{ flex: 1, backgroundColor: '#0b0f19' }}
        onLoadEnd={handleLoadEnd}
        onMessage={(event) => {
          try {
            const data = JSON.parse(event.nativeEvent.data);
            if (!data || typeof data.type !== 'string') return;
            if (data.type === 'MARKER_PRESS' && typeof data.id === 'string') {
              const marker = markers.find(m => m.id === data.id);
              if (marker) onMarkerPress(marker);
            } else if (data.type === 'LONG_PRESS' && onLongPress && Number.isFinite(data.lat) && Number.isFinite(data.lng)) {
              onLongPress({ latitude: data.lat, longitude: data.lng });
            } else if (
              data.type === 'REGION_CHANGE' &&
              onRegionChangeComplete &&
              Number.isFinite(data.latitude) &&
              Number.isFinite(data.longitude) &&
              Number.isFinite(data.latitudeDelta) &&
              Number.isFinite(data.longitudeDelta)
            ) {
              if (data.perf) {
                console.log('[LeafletPerf]', JSON.stringify(data.perf));
              }
              lastInjectedViewRef.current = { lat: data.latitude, lng: data.longitude };
              onRegionChangeComplete({
                latitude: data.latitude,
                longitude: data.longitude,
                latitudeDelta: data.latitudeDelta,
                longitudeDelta: data.longitudeDelta,
              });
            }
          } catch (e) {}
        }}
        scrollEnabled={false}
        bounces={false}
      />
    </View>
  );
};

