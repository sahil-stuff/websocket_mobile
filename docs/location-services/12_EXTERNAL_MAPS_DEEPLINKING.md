# Module 12: External Maps Deep-Linking Launcher

## 🛠️ Module Overview
- **Primary Source Code**: [navigationHelper.ts](file:///home/shahid/projects/WebSocket-Mobile/src/utils/navigationHelper.ts)
- **Assigned Expert**: Senior Mobile Developer
- **Native APIs**: `Linking.openURL`, `Linking.canOpenURL`.

---

## ⚙️ Deep-Linking Launcher Architecture

```typescript
export const startExternalNavigation = async (lat: number, lng: number, label?: string) => {
  const encodedLabel = encodeURIComponent(label || 'Destination');
  const scheme = Platform.select({
    ios: `maps:0,0?q=${encodedLabel}@${lat},${lng}`,
    android: `geo:0,0?q=${lat},${lng}(${encodedLabel})`,
  });
  const googleUrl = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

  try {
    if (scheme && await Linking.canOpenURL(scheme)) {
      await Linking.openURL(scheme);
    } else {
      await Linking.openURL(googleUrl);
    }
  } catch {
    await Linking.openURL(googleUrl);
  }
};
```

---

## ✅ Verification & Test Matrix

| Verification Item | Expected Behavior | Verification Status |
| :--- | :--- | :--- |
| **Android Deep-Link** | Opens native Google Maps app with destination intent | PASS |
| **iOS Deep-Link** | Opens native Apple Maps app with destination intent | PASS |
| **Web Fallback** | Opens `google.com/maps` web browser link if app uninstalled | PASS |
