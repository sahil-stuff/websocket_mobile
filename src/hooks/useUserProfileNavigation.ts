import { useRouter } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../store';

export interface UserIdentityTarget {
  _id?: string;
  id?: string;
  handle?: string;
  name?: string;
  displayName?: string;
  [key: string]: any;
}

/**
 * Pure route resolver function for user profiles.
 * Safe against undefined/null, leading @ symbols, and self-profile detection.
 */
export const resolveProfileRouteTarget = (
  user?: UserIdentityTarget | null,
  currentAuthUser?: { _id?: string; id?: string; handle?: string } | null
): string | null => {
  if (!user) return null;

  // Extract raw handle or ID
  const rawHandle = user.handle || (typeof user === 'string' ? user : undefined);
  const rawId = user._id || user.id;

  // Clean handle if present (strip leading @)
  let normalizedHandle: string | undefined;
  if (typeof rawHandle === 'string') {
    const trimmed = rawHandle.trim().replace(/^@+/, '');
    if (trimmed.length > 0) {
      normalizedHandle = trimmed;
    }
  }

  // Determine target identifier (handle prioritized, ID fallback)
  const target = normalizedHandle || (rawId ? String(rawId).trim() : undefined);
  if (!target) return null;

  // Check if target is the authenticated user
  const authHandle = currentAuthUser?.handle
    ? currentAuthUser.handle.trim().replace(/^@+/, '')
    : undefined;
  const authId = currentAuthUser?._id || currentAuthUser?.id
    ? String(currentAuthUser?._id || currentAuthUser?.id).trim()
    : undefined;

  const isSelf =
    target === 'me' ||
    (Boolean(authHandle) && target.toLowerCase() === authHandle?.toLowerCase()) ||
    (Boolean(authId) && target === authId);

  return isSelf ? 'me' : target;
};

/**
 * Hook for unified navigation to a user's canonical public profile.
 */
export const useUserProfileNavigation = () => {
  const router = useRouter();
  const authUser = useSelector((state: RootState) => state.auth.user);

  const navigateToProfile = (user?: UserIdentityTarget | null): boolean => {
    const routeTarget = resolveProfileRouteTarget(user, authUser);
    if (!routeTarget) {
      return false;
    }

    try {
      router.push(`/(tabs)/profile/${routeTarget}` as any);
      return true;
    } catch (err) {
      console.warn('[useUserProfileNavigation] Navigation failed:', err);
      return false;
    }
  };

  return {
    navigateToProfile,
    resolveTarget: (user?: UserIdentityTarget | null) => resolveProfileRouteTarget(user, authUser)
  };
};

export default useUserProfileNavigation;
