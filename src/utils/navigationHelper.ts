import { Linking, Platform } from 'react-native';

/**
 * Utility to launch native device navigation (Google Maps / Apple Maps)
 * or fallback to Google Maps web directions.
 */
export const startExternalNavigation = (
  lat: number,
  lng: number,
  label?: string,
  profile: 'driving' | 'walking' | 'cycling' = 'driving'
) => {
  const modeMap = { driving: 'd', walking: 'w', cycling: 'b' };
  const mode = modeMap[profile] || 'd';

  const googleUrl = `google.navigation:q=${lat},${lng}&mode=${mode}`;
  const appleUrl = `http://maps.apple.com/?daddr=${lat},${lng}&dirflg=${mode === 'w' ? 'w' : mode === 'b' ? 'r' : 'd'}`;
  const webUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=${profile}`;

  const primaryUrl = Platform.OS === 'ios' ? appleUrl : googleUrl;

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
