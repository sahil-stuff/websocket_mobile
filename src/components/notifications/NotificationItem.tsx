import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { Ionicons, Feather, MaterialIcons } from '@expo/vector-icons';
import { useUserProfileNavigation } from '../../hooks/useUserProfileNavigation';

const formatDistanceToNow = (dateStr: string) => {
  const diff = Date.now() - new Date(dateStr).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
};

interface NotificationItemProps {
  notification: any;
  onRead: (id: string) => void;
  onDelete: (id: string) => void;
  onAction?: (action: string, notificationId: string, relatedHandle?: string) => void;
}

export default function NotificationItem({ notification, onRead, onDelete, onAction }: NotificationItemProps) {
  const { _id, type, message, title, read, isRead, createdAt, relatedUser, sender, relatedPost, status } = notification;
  // Track friend request accept/decline status locally and from persisted status
  const [localStatus, setLocalStatus] = useState<'accepted' | 'declined' | null>(null);
  const persistedStatus = status || (notification as any)?.actionData?.status;
  const effectiveStatus = localStatus || (persistedStatus === 'accepted' || persistedStatus === 'declined' ? persistedStatus : null);
  const isUnread = isRead !== undefined ? !isRead : !read;
  const userObj = relatedUser || sender;
  const hasActor = Boolean(userObj && (userObj.handle || userObj._id || userObj.id || userObj.userId));
  const { navigateToProfile } = useUserProfileNavigation();

  const handleActorPress = () => {
    if (hasActor && userObj) {
      navigateToProfile(userObj);
    }
  };

  const getTime = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return 'Just now';
      const diffMs = Date.now() - d.getTime();
      const diffMins = Math.floor(diffMs / 60000);
      if (diffMins < 60) return `${diffMins}m ago`;
      const diffHrs = Math.floor(diffMins / 60);
      if (diffHrs < 24) return `${diffHrs}h ago`;
      return `${Math.floor(diffHrs / 24)}d ago`;
    } catch {
      return 'Just now';
    }
  };

  const renderIcon = () => {
    const avatarUri = userObj?.profilePicture || userObj?.avatar?.url || userObj?.avatar;
    if (avatarUri) {
      return <Image source={{ uri: avatarUri }} style={styles.avatar} />;
    }
    let iconName = 'notifications';
    let color = '#3b82f6';
    if (type === 'friend_request' || type === 'friend') { iconName = 'person-add'; color = '#10b981'; }
    if (type === 'like') { iconName = 'heart'; color = '#ef4444'; }
    if (type === 'comment') { iconName = 'chatbubble'; color = '#f59e0b'; }

    return (
      <View style={[styles.iconWrap, { backgroundColor: color + '20' }]}>
        <Ionicons name={iconName as any} size={20} color={color} />
      </View>
    );
  };

  return (
    <View style={[styles.container, isUnread && styles.unreadContainer]}>
      {/* Left Column: Actor Avatar (if actor exists) or static Icon */}
      {hasActor ? (
        <TouchableOpacity
          style={styles.leftCol}
          activeOpacity={0.7}
          onPress={handleActorPress}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel={`View ${userObj?.name || userObj?.handle || 'user'}'s profile`}
        >
          {renderIcon()}
        </TouchableOpacity>
      ) : (
        <View style={styles.leftCol}>
          {renderIcon()}
        </View>
      )}

      {/* Middle Column: Actor Name, Notification Body, and Actions */}
      <View style={styles.midCol}>
        {hasActor && userObj?.name ? (
          <TouchableOpacity
            style={styles.actorNameTouchable}
            activeOpacity={0.7}
            onPress={handleActorPress}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={`View ${userObj.name}'s profile`}
          >
            <Text style={styles.bold}>{userObj.name}</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={styles.bodyTouchable}
          activeOpacity={0.8}
          onPress={() => onRead(_id)}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel={message || title || 'Notification body'}
        >
          <Text style={styles.message} numberOfLines={2}>
            {message || title}
          </Text>
          <Text style={styles.time}>{getTime(createdAt)}</Text>
        </TouchableOpacity>

        {/* Replace Accept/Decline buttons with status text once accepted or declined */}
        {(type === 'friend_request' || type === 'friend') && (
          effectiveStatus === 'accepted' ? (
            <Text style={styles.statusTextAccepted}>
              You accepted {userObj?.name || (userObj?.handle ? `@${userObj.handle}` : 'this')}&#39;s friend request
            </Text>
          ) : effectiveStatus === 'declined' ? (
            <Text style={styles.statusTextDeclined}>Declined</Text>
          ) : (
            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={styles.actionBtnPrimary}
                activeOpacity={0.7}
                onPress={() => {
                  setLocalStatus('accepted');
                  onAction && onAction('accept', _id, userObj?.handle);
                }}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Accept friend request"
              >
                <Text style={styles.actionBtnPrimaryText}>Accept</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionBtnSecondary}
                activeOpacity={0.7}
                onPress={() => {
                  setLocalStatus('declined');
                  onAction && onAction('decline', _id, userObj?.handle);
                }}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Decline friend request"
              >
                <Text style={styles.actionBtnSecondaryText}>Decline</Text>
              </TouchableOpacity>
            </View>
          )
        )}
      </View>

      {/* Right Column: Unread Dot */}
      <TouchableOpacity
        style={styles.rightCol}
        activeOpacity={0.8}
        onPress={() => onRead(_id)}
        accessible={true}
        accessibilityRole="button"
        accessibilityLabel="Mark notification read"
      >
        {isUnread && <View style={styles.unreadDot} />}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
    backgroundColor: '#0f172a',
  },
  unreadContainer: {
    backgroundColor: '#1e293b',
  },
  leftCol: {
    marginRight: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  midCol: {
    flex: 1,
    justifyContent: 'center',
  },
  actorNameTouchable: {
    alignSelf: 'flex-start',
    marginBottom: 2,
  },
  bodyTouchable: {
    width: '100%',
  },
  message: {
    color: '#f8fafc',
    fontSize: 14,
    lineHeight: 20,
  },
  bold: {
    fontWeight: 'bold',
  },
  time: {
    color: '#64748b',
    fontSize: 12,
    marginTop: 4,
  },
  rightCol: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 24,
  },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#3b82f6',
  },
  actionsRow: {
    flexDirection: 'row',
    marginTop: 10,
    gap: 10,
  },
  actionBtnPrimary: {
    backgroundColor: '#3b82f6',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 16,
  },
  actionBtnPrimaryText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 13,
  },
  actionBtnSecondary: {
    backgroundColor: '#334155',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 16,
  },
  actionBtnSecondaryText: {
    color: '#cbd5e1',
    fontWeight: 'bold',
    fontSize: 13,
  },
  statusTextAccepted: {
    color: '#10b981',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 8,
  },
  statusTextDeclined: {
    color: '#94a3b8',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 8,
  }
});
