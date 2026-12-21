import { Linking, Platform } from 'react-native';

export type ExternalNavProfile = 'driving' | 'walking' | 'cycling';

export function buildExternalNavigationUrls(
  lat: number,
  lng: number,
  label?: string,
  profile: ExternalNavProfile = 'driving',
  os: string = Platform.OS
) {
  const modeMap: Record<ExternalNavProfile, string> = { driving: 'd', walking: 'w', cycling: 'b' };
  const mode = modeMap[profile] || 'd';

  const googleUrl = `google.navigation:q=${lat},${lng}&mode=${mode}`;
  // Apple Maps dirflg: d=driving, w=walking, c=cycling (never r=transit for cycling)
  const appleDirFlg = mode === 'w' ? 'w' : mode === 'b' ? 'c' : 'd';
  const queryLabel = label ? `&q=${encodeURIComponent(label)}` : '';
  const appleUrl = `https://maps.apple.com/?daddr=${lat},${lng}&dirflg=${appleDirFlg}${queryLabel}`;
  const webUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=${profile}`;
  const primaryUrl = os === 'ios' ? appleUrl : googleUrl;

  return { googleUrl, appleUrl, webUrl, primaryUrl };
}

/**
 * Utility to launch native device navigation (Google Maps / Apple Maps)
 * or fallback to Google Maps web directions.
 */
export const startExternalNavigation = (
  lat: number,
  lng: number,
  label?: string,
  profile: ExternalNavProfile = 'driving'
) => {
  const { webUrl, primaryUrl } = buildExternalNavigationUrls(lat, lng, label, profile);

  Linking.canOpenURL(primaryUrl)
    .then((supported) => {
      if (supported) {
        Linking.openURL(primaryUrl);
      } else {
        Linking.openURL(webUrl);
      }
    })
    .catch(() => {
      Linking.openURL(webUrl);
    });
};
