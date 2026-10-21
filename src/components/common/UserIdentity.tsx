import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StyleProp,
  ViewStyle,
  TextStyle,
  ImageStyle
} from 'react-native';
import { Image } from 'expo-image';
import { useTheme } from '../../hooks/useTheme';
import { useUserProfileNavigation, UserIdentityTarget } from '../../hooks/useUserProfileNavigation';
import { getMediaUrl } from '../../utils/mediaUtils';

export interface UserIdentityProps {
  user?: UserIdentityTarget | null;
  /** Whether to show the avatar image or placeholder (default: true) */
  showAvatar?: boolean;
  /** Avatar size preset or numeric diameter (default: 'md') */
  avatarSize?: 'xs' | 'sm' | 'md' | 'lg' | number;
  /** Whether to show the @handle (default: false) */
  showHandle?: boolean;
  /** Whether to show a role badge (default: false) */
  showRole?: boolean;
  /** Role string override if not in user object */
  role?: string;
  /** Whether pressing navigates to profile (default: true) */
  clickable?: boolean;
  /** Custom callback when clicked (overrides default profile navigation) */
  onPress?: () => void;
  /** Sub-element / secondary content to render next to or below name */
  subtitle?: React.ReactNode;
  /** Custom style overrides */
  style?: StyleProp<ViewStyle>;
  nameStyle?: StyleProp<TextStyle>;
  handleStyle?: StyleProp<TextStyle>;
  avatarStyle?: StyleProp<ImageStyle>;
  /** Max lines for name text (default: 1) */
  numberOfLines?: number;
  /** Custom accessibility label */
  accessibilityLabel?: string;
}

const SIZE_MAP = {
  xs: 24,
  sm: 32,
  md: 40,
  lg: 48,
};

export const UserIdentity: React.FC<UserIdentityProps> = ({
  user,
  showAvatar = true,
  avatarSize = 'md',
  showHandle = false,
  showRole = false,
  role,
  clickable = true,
  onPress,
  subtitle,
  style,
  nameStyle,
  handleStyle,
  avatarStyle,
  numberOfLines = 1,
  accessibilityLabel
}) => {
  const { colors, isDark } = useTheme();
  const { navigateToProfile, resolveTarget } = useUserProfileNavigation();

  const size = typeof avatarSize === 'number' ? avatarSize : SIZE_MAP[avatarSize] || SIZE_MAP.md;

  const displayName = user?.name || user?.displayName || (user?.handle ? `@${user.handle.replace(/^@+/, '')}` : 'Unknown');
  const rawHandle = user?.handle ? user.handle.replace(/^@+/, '') : undefined;
  const rawAvatar = user?.avatar?.url || user?.avatarUrl || user?.avatar;
  const avatarUri = rawAvatar ? getMediaUrl(rawAvatar) : undefined;
  const effectiveRole = role || user?.role;

  const canNavigate = Boolean(resolveTarget(user));
  const isInteractive = clickable && (Boolean(onPress) || canNavigate);

  const handlePress = () => {
    if (!isInteractive) return;
    if (onPress) {
      onPress();
    } else {
      navigateToProfile(user);
    }
  };

  const initial = displayName ? displayName[0]?.toUpperCase() : '?';

  const avatarElement = showAvatar ? (
    avatarUri ? (
      <Image
        source={{ uri: avatarUri }}
        style={[
          styles.avatar,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: colors.subCardBg,
          },
          avatarStyle,
        ]}
        contentFit="cover"
        transition={200}
      />
    ) : (
      <View
        style={[
          styles.avatarPlaceholder,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: isDark ? '#334155' : '#cbd5e1',
          },
          avatarStyle,
        ]}
      >
        <Text style={[styles.avatarInitial, { fontSize: Math.max(10, Math.floor(size * 0.42)), color: colors.textPrimary }]}>
          {initial}
        </Text>
      </View>
    )
  ) : null;

  const textContent = (
    <View style={styles.textContainer}>
      <View style={styles.nameRow}>
        <Text
          style={[styles.name, { color: colors.textPrimary }, nameStyle]}
          numberOfLines={numberOfLines}
        >
          {displayName}
        </Text>
        {showRole && effectiveRole && (
          <View style={[styles.roleBadge, { backgroundColor: isDark ? 'rgba(59, 130, 246, 0.2)' : '#dbeafe' }]}>
            <Text style={[styles.roleText, { color: isDark ? '#60a5fa' : '#2563eb' }]}>
              {effectiveRole}
            </Text>
          </View>
        )}
      </View>

      {showHandle && rawHandle && (
        <Text
          style={[styles.handle, { color: colors.textMuted }, handleStyle]}
          numberOfLines={1}
        >
          @{rawHandle}
        </Text>
      )}

      {subtitle}
    </View>
  );

  const content = (
    <View style={[styles.container, style]}>
      {avatarElement}
      {textContent}
    </View>
  );

  if (isInteractive) {
    return (
      <TouchableOpacity
        onPress={handlePress}
        activeOpacity={0.7}
        accessible={true}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel || `View ${displayName}'s profile`}
        accessibilityHint="Navigates to public profile"
      >
        {content}
      </TouchableOpacity>
    );
  }

  return content;
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  avatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  avatarInitial: {
    fontWeight: 'bold',
  },
  textContainer: {
    flexShrink: 1,
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  name: {
    fontSize: 14,
    fontWeight: '600',
  },
  handle: {
    fontSize: 12,
    marginTop: 1,
  },
  roleBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  roleText: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
});

export default UserIdentity;
