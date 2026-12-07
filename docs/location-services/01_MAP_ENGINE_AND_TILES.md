# Module 01: Map Engine & Vector Tiles Breakdown

## 🛠️ Module Overview
- **Primary Source Code**: [LeafletMapView.tsx](file:///home/shahid/projects/WebSocket-Mobile/src/components/map/LeafletMapView.tsx)
- **Assigned Expert**: Senior Mobile & Web Specialist
- **Core Technology**: React Native WebView, Leaflet v1.9.4, OpenStreetMap Tile API, Esri World Dark Gray Fallback, CSS 3D Transforms.

---

## ⚙️ Component Architecture & Features

### 1. OpenStreetMap Crisp Dark Tile Provider (No API Key)
```javascript
const primaryTile = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  subdomains: 'abc',
  className: 'dark-mode-fallback-tile',
  attribution: '&copy; OpenStreetMap'
});
```
- **CSS Filter**: `filter: invert(100%) hue-rotate(180deg) brightness(85%) contrast(90%);`
- **Rationale**: 100% open access, zero rate limiting, no API keys, and 0 watermark overlays.

### 2. Automatic Esri Dark Gray Fallback
```javascript
const fallbackTile = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 19,
  attribution: 'Tiles &copy; Esri'
});
```
- **Trigger**: Automatic `primaryTile.on('tileerror')` listener.

### 3. Organic 3D Perspective Navigation View Mode
- **CSS Style**: `#map.nav-mode { transform: rotateX(42deg) scale(1.15); transform-origin: 50% 85%; }`
- **Activation**: Enabled dynamically when `isNavigating` is set to `true`.

### 4. 3D Arrow Navigation Pointer & Markers
- Custom SVG 3D location pointer (`.organic-user-arrow`) with dynamic heading rotation angle ($\text{0--360}^\circ$).
- Glowing category markers for Users (`#3b82f6`), Events (`#22c55e`), Dating (`#ec4899`), and Business (`#f59e0b`).

---

## ✅ Verification & Test Matrix

| Verification Item | Expected Behavior | Verification Status |
| :--- | :--- | :--- |
| **Tile Watermark Check** | Zero "API KEY REQUIRED" diagonal text on map canvas | PASS |
| **3D Tilt Perspective** | Smooth 42° tilt transition when starting navigation | PASS |
| **Heading Rotation** | User arrow rotates smoothly in sync with compass sensor | PASS |
| **Tile Error Fallback** | Fallback to Esri Dark Canvas if primary fails | PASS |
| **Marker Injection** | Markers update in real-time without reloading WebView | PASS |
