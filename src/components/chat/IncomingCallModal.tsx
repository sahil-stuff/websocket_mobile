import React, { useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Modal, Image, Animated,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { getSocketServerUrl } from '../../core/api/endpoints';
import { socketClient } from '../../core/socket/socketClient';
import { ASTRA_APP } from '../../theme/astraAppTokens';

/** Prepend server base URL to a relative avatar path */
function resolveAvatar(path?: string | null): string | undefined {
  if (!path) return undefined;
  if (path.startsWith('http')) return path;
  const serverUrl = getSocketServerUrl();
  return `${serverUrl}/${path.startsWith('/') ? path.slice(1) : path}`;
}

interface IncomingCallData {
  callId: string;
  callerId?: string;
  callerName?: string;
  callerAvatar?: string;
  callType?: 'audio' | 'video';
  groupId?: string;
  groupName?: string;
  isGroup?: boolean;
}

export default function IncomingCallModal() {
  const [incomingCall, setIncomingCall] = useState<IncomingCallData | null>(null);
  const router = useRouter();
  const pulseAnim = React.useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // Start subtle pulse animation when call is active
    let loop: Animated.CompositeAnimation | null = null;
    if (incomingCall) {
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.15, duration: 800, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
        ])
      );
      loop.start();
    } else {
      pulseAnim.setValue(1);
    }

    return () => {
      loop?.stop();
    };
  }, [incomingCall]);

  useEffect(() => {
    // 1-on-1 direct call incoming
    const handleDirectCallIncoming = (data: any) => {
      console.log('[IncomingCallModal] Incoming 1-on-1 call received:', data);
      const incomingId = data?.callId || data?._id || data?.id;
      if (!incomingId) return;
      const callerId = data.callerId || data.caller?._id || data.from;
      // Acknowledge real receipt to server so caller transitions connecting -> ringing
      socketClient.getSocket()?.emit('call:ringing_ack', { callId: incomingId, callerId });
      setIncomingCall({
        callId: incomingId,
        callerId,
        callerName: data.callerName || data.caller?.name || data.fromName || 'Incoming Call',
        callerAvatar: data.callerAvatar || data.caller?.avatar,
        callType: data.callType || data.type || 'audio',
        isGroup: false,
      });
    };

    // Group call incoming
    const handleGroupCallIncoming = (data: any) => {
      console.log('[IncomingCallModal] Incoming group call received:', data);
      const incomingId = data?.callId || data?._id || data?.id;
      if (!incomingId) return;
      setIncomingCall({
        callId: incomingId,
        callerId: data.callerId,
        callerName: data.callerName || 'Someone',
        callerAvatar: data.callerAvatar,
        callType: data.callType || data.type || 'audio',
        groupId: data.groupId,
        groupName: data.groupName || 'Group Call',
        isGroup: true,
      });
    };

    // Call ended/declined remotely — dismiss only if callId matches or none specified
    const handleCallEnded = (data?: any) => {
      const endedCallId = data?.callId || data?._id || data?.id;
      setIncomingCall((prev) => {
        if (!prev) return null;
        if (!endedCallId || prev.callId === endedCallId) {
          return null;
        }
        return prev;
      });
    };

    // Call cancelled (1:1 glare or caller cancel)
    const handleCallCancelled = (data?: any) => {
      const cancelledCallId = data?.callId || data?._id || data?.id;
      setIncomingCall((prev) => {
        if (!prev || prev.isGroup) return prev;
        if (!cancelledCallId || prev.callId === cancelledCallId) {
          return null;
        }
        return prev;
      });
    };

    // Group call ring cancelled before answer
    const handleGroupRingCancelled = (data?: any) => {
      const cancelledCallId = data?.callId;
      const cancelledGroupId = data?.groupId;
      setIncomingCall((prev) => {
        if (!prev || !prev.isGroup) return prev;
        if (
          (cancelledCallId && prev.callId === cancelledCallId) ||
          (cancelledGroupId && prev.groupId === cancelledGroupId)
        ) {
          return null;
        }
        return prev;
      });
    };

    const handleIncomingFromBus = (data: any) => {
      if (data?.isGroup || data?.groupId) {
        handleGroupCallIncoming(data);
      } else {
        handleDirectCallIncoming(data);
      }
    };

    // Register with global socket event bus callback listener (survives socket reconnects)
    const { registerIncomingCallListener } = require('../../core/socket/socketEventBus');
    registerIncomingCallListener(handleIncomingFromBus, handleCallEnded);

    const socket = socketClient.getSocket();
    const attachDirect = (s: any) => {
      if (!s) return;
      s.on('call:incoming', handleDirectCallIncoming);
      s.on('call:ended', handleCallEnded);
      s.on('call:cancelled', handleCallCancelled);
      s.on('group:call:incoming', handleGroupCallIncoming);
      s.on('group:call:ended', handleCallEnded);
      s.on('group:call:ring-cancelled', handleGroupRingCancelled);
    };

    const detachDirect = (s: any) => {
      if (!s) return;
      s.off('call:incoming', handleDirectCallIncoming);
      s.off('call:ended', handleCallEnded);
      s.off('call:cancelled', handleCallCancelled);
      s.off('group:call:incoming', handleGroupCallIncoming);
      s.off('group:call:ended', handleCallEnded);
      s.off('group:call:ring-cancelled', handleGroupRingCancelled);
    };

    return socketClient.onSocketChange((nextSocket) => {
      if (!nextSocket) return;
      attachDirect(nextSocket);
      return () => detachDirect(nextSocket);
    });
  }, []);

  if (!incomingCall) return null;

  const handleAccept = () => {
    const call = incomingCall;
    setIncomingCall(null);

    const socket = socketClient.getSocket();
    if (call.isGroup && call.groupId) {
      router.push(`/(tabs)/chats/groups/call/${call.groupId}?mode=accept&callId=${call.callId}&type=${call.callType || 'audio'}` as any);
    } else {
      // Let CallScreen / useCallManager emit call:accept once RTCPeerConnection listeners are mounted
      router.push(`/call/${call.callId}?mode=accept&type=${call.callType || 'audio'}&callerId=${call.callerId || ''}&chatName=${encodeURIComponent(call.callerName || 'Call')}&avatarUrl=${encodeURIComponent(call.callerAvatar || '')}` as any);
    }
  };

  const handleDecline = () => {
    const call = incomingCall;
    setIncomingCall(null);

    const socket = socketClient.getSocket();
    if (call.isGroup && call.groupId) {
      socket?.emit('group:call:decline', { callId: call.callId });
    } else {
      socket?.emit('call:reject', { callId: call.callId });
    }
  };

  return (
    <Modal
      transparent
      animationType="fade"
      visible={!!incomingCall}
      presentationStyle="overFullScreen"
      statusBarTranslucent
      hardwareAccelerated
      onRequestClose={handleDecline}
    >
      <View style={s.overlay}>
        <View style={s.card}>
          <Text style={s.title}>{incomingCall.isGroup ? 'Group Call' : 'Incoming Call'}</Text>
          
          <Animated.View style={[s.avatarContainer, { transform: [{ scale: pulseAnim }] }]}>
            {resolveAvatar(incomingCall.callerAvatar) ? (
              <Image source={{ uri: resolveAvatar(incomingCall.callerAvatar) }} style={s.avatar} />
            ) : (
              <View style={s.avatarPlaceholder}>
                <Text style={s.avatarText}>
                  {(incomingCall.groupName || incomingCall.callerName)?.[0]?.toUpperCase() || 'C'}
                </Text>
              </View>
            )}
          </Animated.View>

          <Text style={s.callerName}>
            {incomingCall.isGroup ? incomingCall.groupName : incomingCall.callerName}
          </Text>
          <Text style={s.callTypeSub}>
            Incoming {incomingCall.callType === 'video' ? 'Video' : 'Audio'} Call...
          </Text>

          {/* Action Buttons */}
          <View style={s.actions}>
            <TouchableOpacity style={[s.btn, s.btnDecline]} onPress={handleDecline}>
              <MaterialIcons name="call-end" size={28} color="#fff" />
              <Text style={s.btnText}>Decline</Text>
            </TouchableOpacity>

            <TouchableOpacity style={[s.btn, s.btnAccept]} onPress={handleAccept}>
              <MaterialIcons
                name={incomingCall.callType === 'video' ? 'videocam' : 'call'}
                size={28}
                color="#fff"
              />
              <Text style={s.btnText}>Accept</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: ASTRA_APP.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    zIndex: 99999,
    elevation: 99999,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: ASTRA_APP.surfaceSolid,
    borderRadius: ASTRA_APP.radiusModal,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: ASTRA_APP.borderStrong,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
  },
  title: {
    fontSize: 13,
    color: ASTRA_APP.textMuted,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    marginBottom: 20,
  },
  avatarContainer: {
    marginBottom: 18,
  },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
  },
  avatarPlaceholder: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: ASTRA_APP.brand,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: ASTRA_APP.borderStrong,
  },
  avatarText: {
    fontSize: 36,
    color: ASTRA_APP.textOnBrand,
    fontWeight: 'bold',
  },
  callerName: {
    fontSize: 22,
    fontWeight: '700',
    color: ASTRA_APP.textPrimary,
    marginBottom: 6,
    textAlign: 'center',
  },
  callTypeSub: {
    fontSize: 14,
    color: ASTRA_APP.cyanText,
    marginBottom: 32,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    gap: 16,
  },
  btn: {
    flex: 1,
    height: 56,
    borderRadius: ASTRA_APP.radiusPill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnDecline: {
    backgroundColor: ASTRA_APP.rose,
  },
  btnAccept: {
    backgroundColor: ASTRA_APP.emerald,
  },
  btnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
});
