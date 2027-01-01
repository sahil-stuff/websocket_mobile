import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, Platform, StatusBar, Image, FlatList, Animated, Modal, Easing, Dimensions, PanResponder, TextInput, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallManager, CallRole } from '../../src/hooks/useCallManager';
import { useSelector } from 'react-redux';
import { RootState } from '../../src/store';
import { MaterialIcons, Feather, FontAwesome5 } from '@expo/vector-icons';
import { socketClient } from '../../src/core/socket/socketClient';
import * as Clipboard from 'expo-clipboard';
import { WebView } from 'react-native-webview';
import { Audio } from 'expo-av';
import LottieView from 'lottie-react-native';
import SynergyBadge from '../../src/components/SynergyBadge';
import ModalWrapper from '../../src/components/ui/ModalWrapper';

import PreJoinModal from '../../src/components/voice/PreJoinModal';
import AdminModerationModal from '../../src/components/voice/AdminModerationModal';
import { axiosClient } from '../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../src/core/api/endpoints';
import { useUserProfileNavigation } from '../../src/hooks/useUserProfileNavigation';
import { RTCView } from '../../src/utils/webrtcHelper';
import { getMediaUrl } from '../../src/utils/mediaUtils';

const { height: windowHeight, width: windowWidth } = Dimensions.get('window');

// Mock Sounds
const SOUNDBOARD_SOUNDS = [
  { id: 'applause', name: 'Applause', icon: 'sign-language' },
  { id: 'crickets', name: 'Crickets', icon: 'bug' },
  { id: 'drumroll', name: 'Drumroll', icon: 'drum' },
  { id: 'laugh', name: 'Laugh', icon: 'laugh' },
];

const GIFTS = [
  { id: 'rose', name: 'Rose', emoji: '🌹', price: 10 },
  { id: 'crown', name: 'Crown', emoji: '👑', price: 100 },
  { id: 'diamond', name: 'Diamond', emoji: '💎', price: 500 },
];

export default function VoiceRoomScreen() {
  const params = useLocalSearchParams<{
    id: string;
    roomName?: string;
    avatarUrl?: string;
    initialRole?: string;
    roomMode?: string;
  }>();
  const id = params.id as string;
  const roomName = params.roomName || 'Voice Room';
  const initialRole = (params.initialRole as CallRole) || 'listener';
  const roomMode = params.roomMode || 'NORMAL';

  const router = useRouter();
  const currentUser = useSelector((state: RootState) => state.auth.user);
  const { navigateToProfile } = useUserProfileNavigation();

  const [roomModeState, setRoomModeState] = useState<'NORMAL' | 'SPATIAL'>((roomMode as any) || 'NORMAL');

  const {
    state,
    callStatus,
    callDuration,
    formatDuration,
    isMuted,
    isSpeakerOn,
    joinCall,
    leaveCall,
    toggleMute,
    toggleSpeaker,
    changeRole,
    updateParticipantRole,
    updateParticipantMute,
    kickParticipant,
    role
  } = useCallManager(id, 'audio', true, initialRole, roomModeState as any);

  const socket = socketClient.getSocket();

  // Modals State
  const [isPreJoinOpen, setIsPreJoinOpen] = useState(true);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [selectedUserForRbac, setSelectedUserForRbac] = useState<any | null>(null);

  // Auto detect host role if current user is channel creator
  useEffect(() => {
    if (!id) return;
    const fetchChannelDetails = async () => {
      try {
        const res = await axiosClient.get(ENDPOINTS.VOICE.DETAIL(id));
        const data = res.data.data || res.data;
        if (data) {
          const creatorId = data.creator?._id || data.creator?.id || data.creator;
          if (creatorId && (creatorId === currentUser?._id || creatorId === 'me')) {
            if (role !== 'host') changeRole('host');
          }
        }
      } catch (e) {
        console.warn('Error fetching channel details:', e);
      }
    };
    fetchChannelDetails();
  }, [id, currentUser?._id]);

  // Floating Reactions State
  const [reactions, setReactions] = useState<{ id: number; emoji: string; animValue: Animated.Value }[]>([]);
  const reactionIdCounter = useRef(0);

  // Soundboard State
  const [isSoundboardOpen, setIsSoundboardOpen] = useState(false);
  const [playingSound, setPlayingSound] = useState<string | null>(null);

  // Gift State
  const [isGiftSheetOpen, setIsGiftSheetOpen] = useState(false);
  const [selectedReceiver, setSelectedReceiver] = useState<string | null>(null);
  const [activeGift, setActiveGift] = useState<{ id: string; name: string; emoji: string; from: string; to: string } | null>(null);

  // Games & Media State
  const [isGamesSheetOpen, setIsGamesSheetOpen] = useState(false);
  const [activeGame, setActiveGame] = useState<'ludo' | null>(null);
  const [activeMedia, setActiveMedia] = useState<'surfing' | null>(null);

  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);
  const [pendingRequests, setPendingRequests] = useState<{ userId: string; userName: string }[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const peakParticipants = useRef(0);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handlePreJoinConfirm = (selectedRole: CallRole, micMuted: boolean, speakerOn: boolean) => {
    setIsPreJoinOpen(false);
    if (micMuted !== isMuted) toggleMute();
    if (speakerOn !== isSpeakerOn) toggleSpeaker();
    const effectiveRole = role === 'host' ? 'host' : selectedRole;
    joinCall(id, effectiveRole);
    if (effectiveRole !== role) {
      changeRole(effectiveRole);
    }
  };

  useEffect(() => {
    if (roomModeState !== 'NORMAL') return;
    state.participants.forEach((p) => {
      if (p.userId === currentUser?._id || !p.stream || typeof p.stream.getAudioTracks !== 'function') {
        return;
      }
      try {
        p.stream.getAudioTracks().forEach((track: any) => {
          if (typeof track._setVolume === 'function') track._setVolume(1);
          track.enabled = true;
        });
      } catch (e) {
        console.warn('[VoiceRoom] Failed to reset normal audio volume:', e);
      }
    });
  }, [roomModeState, state.participants, currentUser?._id]);

  useEffect(() => {
    if (callStatus === 'ended' || callStatus === 'failed') {
      const timer = setTimeout(() => router.back(), 2000);
      return () => clearTimeout(timer);
    }
  }, [callStatus, router]);

  // Reaction, Hand Raise & Moderation Socket Listeners
  useEffect(() => {
    if (!socket) return;

    const handleReaction = (data: { emoji: string; from?: string }) => {
      if (data.from && data.from === currentUser?._id) return;
      triggerReaction(data.emoji);
    };

    const handleSoundPlayed = (data: { soundId: string }) => {
      setPlayingSound(data.soundId);
      setTimeout(() => setPlayingSound(null), 3000);
    };

    const handleGiftReceived = (data: { giftId: string; senderName: string; receiverId: string }) => {
      const giftObj = GIFTS.find(g => g.id === data.giftId) || GIFTS[0];
      setActiveGift({
        id: giftObj.id,
        name: giftObj.name,
        emoji: giftObj.emoji,
        from: data.senderName,
        to: data.receiverId
      });
      setTimeout(() => {
        setActiveGift(null);
      }, 4000);
    };

    const handleAccessRequested = (data: any) => {
      const uid = data.userId || data.user?._id || data.user?.id || data.requesterId;
      const uName = data.userName || data.user?.name || data.user?.handle || 'Participant';
      if (!uid) return;
      setPendingRequests(prev => {
        if (prev.some(r => r.userId === uid)) return prev;
        return [...prev, { userId: uid, userName: uName }];
      });
      if (role === 'host' || role === 'co-host') {
        showToast(`✋ ${uName} requested to speak on Stage`);
      }
    };

    const handleRoleUpdated = (data: { targetUserId?: string; userId?: string; newRole: CallRole }) => {
      const targetId = data.targetUserId || data.userId;
      if (targetId) {
        updateParticipantRole(targetId, data.newRole);
      }
      if (targetId === currentUser?._id) {
        changeRole(data.newRole);
        showToast(`🎭 Your stage role updated to ${data.newRole.toUpperCase()}`);
      }
    };

    const handleUserMuted = (data: { targetUserId?: string; userId?: string; isMuted: boolean }) => {
      const targetId = data.targetUserId || data.userId;
      if (targetId) {
        updateParticipantMute(targetId, data.isMuted);
      }
      if (targetId === currentUser?._id) {
        if (data.isMuted !== isMuted) toggleMute();
        showToast(data.isMuted ? '🔇 Muted by Host' : '🎙️ Unmuted by Host');
      }
    };

    socket.on('voice-room:reaction', handleReaction);
    socket.on('voice-room:reaction-received', handleReaction);
    socket.on('voice-room:sound-played', handleSoundPlayed);
    socket.on('voice-room:gift-received', handleGiftReceived);
    socket.on('voice:access-requested', handleAccessRequested);
    socket.on('voice:hand-raised', handleAccessRequested);
    socket.on('voice-room:speak-requested', handleAccessRequested);
    socket.on('voice:role-updated', handleRoleUpdated);
    socket.on('voice-room:role-updated', handleRoleUpdated);
    socket.on('voice-room:speak-approved', (d: any) => handleRoleUpdated({ userId: d.userId, newRole: 'speaker' }));
    socket.on('voice:participant-muted', handleUserMuted);
    socket.on('voice-room:user-muted', handleUserMuted);

    return () => {
      socket.off('voice-room:reaction', handleReaction);
      socket.off('voice-room:reaction-received', handleReaction);
      socket.off('voice-room:sound-played', handleSoundPlayed);
      socket.off('voice-room:gift-received', handleGiftReceived);
      socket.off('voice:access-requested', handleAccessRequested);
      socket.off('voice:hand-raised', handleAccessRequested);
      socket.off('voice-room:speak-requested', handleAccessRequested);
      socket.off('voice:role-updated', handleRoleUpdated);
      socket.off('voice-room:role-updated', handleRoleUpdated);
      socket.off('voice-room:speak-approved');
      socket.off('voice:participant-muted', handleUserMuted);
      socket.off('voice-room:user-muted', handleUserMuted);
    };
  }, [socket, currentUser?._id, changeRole, updateParticipantRole, updateParticipantMute, role, isMuted, toggleMute]);

  const handleHandRaise = () => {
    if (!socket) return;
    const myName = currentUser?.name || (currentUser as any)?.handle || (currentUser as any)?.username || 'Participant';
    socket.emit('voice-room:request-speak', { roomId: id });
    socket.emit('voice:request-access', { channelId: id, userId: currentUser?._id, userName: myName });
    socket.emit('voice:hand-raised', { channelId: id, userId: currentUser?._id, userName: myName });
    showToast('✋ Request Sent! Host will review your stage request.');
  };

  // Handle Reactions
  const triggerReaction = useCallback((emoji: string) => {
    const rId = reactionIdCounter.current++;
    const animValue = new Animated.Value(0);
    
    setReactions(prev => [...prev, { id: rId, emoji, animValue }]);
    
    Animated.timing(animValue, {
      toValue: 1,
      duration: 3000,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start(() => {
      setReactions(prev => prev.filter(r => r.id !== rId));
    });
  }, []);

  const sendReaction = () => {
    if (socket) {
      const emoji = '❤️';
      // Emit to server so it broadcasts to all room participants
      socket.emit('voice-room:reaction', { emoji, from: currentUser?._id, roomId: id });
      triggerReaction(emoji); // show locally immediately (optimistic)
    }
  };

  const playSound = (soundId: string) => {
    if (socket) {
      // Emit server event to broadcast to all room participants
      socket.emit('voice-room:soundboard', { soundId, roomId: id, by: currentUser?._id });
      // Note: do NOT emit 'voice-room:sound-played' here — that is a server→client broadcast event.
      // The local sound will play when the server echoes 'voice-room:sound-played' back.
    }
    setIsSoundboardOpen(false);
  };

  const sendGift = (giftId: string) => {
    if (socket && selectedReceiver) {
      socket.emit('voice-room:send-gift', { 
        giftId, 
        roomId: id, 
        from: currentUser?._id, 
        to: selectedReceiver,
        receiverId: selectedReceiver,
      });
      // Close sheet
      setIsGiftSheetOpen(false);
      setSelectedReceiver(null);
    }
  };

  // Group participants ensuring self is not duplicated
  const participantMap = new Map<string, any>();
  
  Array.from(state.participants.values()).forEach(p => {
    if (p.userId && p.userId !== currentUser?._id) {
      participantMap.set(p.userId, p);
    }
  });

  const selfParticipant = {
    userId: currentUser?._id || 'me',
    userName: (currentUser?.name || 'You') + ' (You)',
    avatar: (currentUser as any)?.avatar || (currentUser as any)?.avatarUrl,
    hasVideo: false,
    hasAudio: !isMuted,
    isMuted: isMuted,
    isVideoOff: true,
    role: role
  };

  participantMap.set(selfParticipant.userId, selfParticipant);

  const fullList = Array.from(participantMap.values());

  useEffect(() => {
    if (fullList.length > peakParticipants.current) {
      peakParticipants.current = fullList.length;
    }
  }, [fullList.length]);

  const stageParticipants = fullList.filter(p => p.role !== 'listener');
  const audienceParticipants = fullList.filter(p => p.role === 'listener');

  const getInitials = (name: string) => name.substring(0, 2).toUpperCase();

  const isHost = role === 'host';

  const renderAvatar = (p: any, size: number = 60) => {
    const avatarUri = getMediaUrl(p.avatar || p.avatarUrl);
    return (
      <View style={[styles.avatarContainer, { width: size, height: size, borderRadius: size / 2 }]}>
        {avatarUri ? (
          <Image
            source={{ uri: avatarUri }}
            style={{ width: size - 4, height: size - 4, borderRadius: (size - 4) / 2 }}
          />
        ) : (
          <Text style={[styles.avatarText, { fontSize: size / 2.5 }]}>{getInitials(p.userName)}</Text>
        )}
        {p.isMuted && (
          <View style={styles.mutedBadge}>
            <MaterialIcons name="mic-off" size={size / 4} color="#fff" />
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={leaveCall} style={styles.headerBtn}>
          <Feather name="chevron-down" size={24} color="#fff" />
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <Text style={styles.headerTitle}>{roomName}</Text>
          <Text style={styles.headerSubtitle}>
            {callStatus === 'connected' ? formatDuration(callDuration) : callStatus}
          </Text>
        </View>
        <View style={[styles.headerBtn, { flexDirection: 'row', width: 'auto', alignItems: 'center' }]}>
          <TouchableOpacity
            onPress={() => setRoomModeState(prev => prev === 'SPATIAL' ? 'NORMAL' : 'SPATIAL')}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: 10,
              backgroundColor: roomModeState === 'SPATIAL' ? 'rgba(234,179,8,0.2)' : 'rgba(255,255,255,0.1)',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              marginRight: 4,
              borderWidth: 1,
              borderColor: roomModeState === 'SPATIAL' ? '#eab308' : 'transparent'
            }}
          >
            <FontAwesome5 name="compass" size={12} color={roomModeState === 'SPATIAL' ? '#eab308' : '#fff'} />
            <Text style={{ color: roomModeState === 'SPATIAL' ? '#eab308' : '#fff', fontSize: 11, fontWeight: 'bold' }}>
              {roomModeState === 'SPATIAL' ? 'Spatial' : 'Grid'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={async () => {
            await Clipboard.setStringAsync(`webrtcmobile://voice-room/${id}`);
            alert('Room link copied!');
          }} style={{ padding: 6 }}>
            <Feather name="share-2" size={20} color="#fff" />
          </TouchableOpacity>
          {(role === 'host' || role === 'co-host') && (
            <TouchableOpacity onPress={() => setIsAdminModalOpen(true)} style={{ padding: 6 }}>
              <MaterialIcons name="security" size={22} color="#6C5CE7" />
            </TouchableOpacity>
          )}
          {role === 'host' && (
            <TouchableOpacity onPress={() => setIsAnalyticsOpen(true)} style={{ padding: 6 }}>
              <MaterialIcons name="bar-chart" size={22} color="#fff" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Floating In-App Toast Banner */}
      {toastMessage && (
        <View style={styles.toastBanner}>
          <MaterialIcons name="info-outline" size={20} color="#3b82f6" />
          <Text style={styles.toastText}>{toastMessage}</Text>
        </View>
      )}

      {/* Floating Host Hand-Raise Stage Request Modal Card Overlay */}
      {(role === 'host' || role === 'co-host') && pendingRequests.length > 0 && (
        <Modal transparent visible animationType="fade">
          <View style={styles.modalAlertOverlay}>
            <View style={styles.modalAlertCard}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                <View style={styles.handIconBadge}>
                  <MaterialIcons name="pan-tool" size={24} color="#eab308" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalAlertTitle}>Stage Speak Request</Text>
                  <Text style={styles.modalAlertSubtitle}>
                    <Text style={{ fontWeight: 'bold', color: '#fff' }}>{pendingRequests[0].userName}</Text> wants to join Stage as Speaker
                  </Text>
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                <TouchableOpacity
                  style={[styles.modalAlertBtn, { backgroundColor: '#22c55e' }]}
                  onPress={() => {
                    const req = pendingRequests[0];
                    updateParticipantRole(req.userId, 'speaker');
                    socket?.emit('voice-room:approve-speak', { roomId: id, targetUserId: req.userId });
                    socket?.emit('voice:approve-access', { channelId: id, targetUserId: req.userId, approvedRole: 'speaker' });
                    socket?.emit('voice:role-updated', { channelId: id, userId: req.userId, newRole: 'speaker' });
                    setPendingRequests(prev => prev.slice(1));
                    showToast(`✅ Promoted ${req.userName} to Stage Speaker`);
                  }}
                >
                  <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 13 }}>Accept & Promote</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.modalAlertBtn, { backgroundColor: 'rgba(255,255,255,0.1)' }]}
                  onPress={() => {
                    setPendingRequests(prev => prev.slice(1));
                  }}
                >
                  <Text style={{ color: '#94a3b8', fontWeight: '600', fontSize: 13 }}>Decline</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Content */}
      <View style={styles.content}>
        {roomModeState === 'SPATIAL' ? (
          <SpatialRoomView
            fullList={fullList}
            socket={socket}
            roomId={id}
            currentUser={currentUser}
            renderAvatar={renderAvatar}
          />
        ) : (
          <>
            {/* Stage */}
            <Text style={styles.sectionTitle}>Stage ({stageParticipants.length})</Text>
            <View style={styles.stageGrid}>
              {stageParticipants.map(p => (
                <TouchableOpacity
                  key={p.userId}
                  style={styles.stageItem}
                  onPress={() => setSelectedUserForRbac(p)}
                >
                  {renderAvatar(p, 70)}
                  <Text style={styles.userName} numberOfLines={1}>{p.userName}</Text>
                  <Text style={[styles.roleText, p.role === 'host' && { color: '#f59e0b', fontWeight: 'bold' }]}>
                    {p.role === 'host' ? '👑 Host' : '🎙️ Speaker'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Audience */}
            <Text style={styles.sectionTitle}>Audience ({audienceParticipants.length})</Text>
            <FlatList
              data={audienceParticipants}
              keyExtractor={item => item.userId}
              numColumns={4}
              columnWrapperStyle={styles.audienceRow}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.audienceItem}
                  onPress={() => setSelectedUserForRbac(item)}
                >
                  {renderAvatar(item, 50)}
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4, justifyContent: 'center' }}>
                    <Text style={[styles.userNameSmall, { marginTop: 0 }]} numberOfLines={1}>{item.userName}</Text>
                  </View>
                  <Text style={{ color: '#94a3b8', fontSize: 9, fontWeight: 'bold', marginTop: 1 }}>🎧 Listener</Text>
                  <View style={{ transform: [{ scale: 0.75 }], marginTop: 1 }}>
                    <SynergyBadge score={(item as any).synergyScore || 120} />
                  </View>
                </TouchableOpacity>
              )}
            />
          </>
        )}
      </View>

      {/* Floating Animations Layer */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {reactions.map(r => {
          const translateY = r.animValue.interpolate({
            inputRange: [0, 1],
            outputRange: [windowHeight, windowHeight / 3],
          });
          const opacity = r.animValue.interpolate({
            inputRange: [0, 0.8, 1],
            outputRange: [1, 1, 0],
          });
          const scale = r.animValue.interpolate({
            inputRange: [0, 0.5, 1],
            outputRange: [0.5, 1.5, 1],
          });
          // Randomize horizontal position a bit
          const leftPos = (windowWidth / 2) + ((r.id % 5) - 2) * 30;

          return (
            <Animated.View
              key={r.id}
              style={{
                position: 'absolute',
                left: leftPos,
                bottom: 0,
                opacity,
                transform: [{ translateY }, { scale }],
              }}
            >
              <Text style={{ fontSize: 40 }}>{r.emoji}</Text>
            </Animated.View>
          );
        })}
      </View>

      {/* Playing Sound Notification */}
      {playingSound && (
        <View style={styles.soundPlayingBanner}>
          <FontAwesome5 name="music" size={16} color="#fff" />
          <Text style={styles.soundPlayingText}>Playing {SOUNDBOARD_SOUNDS.find(s => s.id === playingSound)?.name}...</Text>
        </View>
      )}

      {/* Gift Animation Overlay */}
      {activeGift && (
        <View style={styles.giftOverlay} pointerEvents="none">
          <LottieView
            source={{ uri: 'https://assets9.lottiefiles.com/packages/lf20_U16Dwa.json' }}
            autoPlay
            loop={false}
            style={{ width: 200, height: 200, marginBottom: 20 }}
          />
          <Text style={styles.giftText}>
            A {activeGift.name} was sent!
          </Text>
        </View>
      )}

      {/* Hidden Audio Stream Receivers for remote participants */}
      {RTCView && (
        <View style={{ width: 0, height: 0, overflow: 'hidden' }} pointerEvents="none">
          {Array.from(state.participants.values()).map(p =>
            p.userId !== currentUser?._id && p.stream && typeof p.stream.toURL === 'function' ? (
              <RTCView key={p.userId} streamURL={p.stream.toURL()} style={{ width: 1, height: 1 }} />
            ) : null
          )}
        </View>
      )}

      {/* Bottom Controls */}
      <View style={styles.bottomControls}>
        
        {/* Left Actions */}
        <View style={styles.actionsGroup}>
          <TouchableOpacity onPress={() => setIsGamesSheetOpen(true)} style={styles.actionBtn}>
            <MaterialIcons name="gamepad" size={20} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setIsSoundboardOpen(true)} style={styles.actionBtn}>
            <FontAwesome5 name="drum" size={20} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setIsGiftSheetOpen(true)} style={styles.actionBtn}>
            <FontAwesome5 name="gift" size={20} color="#eab308" />
          </TouchableOpacity>
          <TouchableOpacity onPress={sendReaction} style={styles.actionBtn}>
            <MaterialIcons name="favorite" size={24} color="#ef4444" />
          </TouchableOpacity>
        </View>

        {/* Center / Role specific */}
        <View style={styles.actionsGroupCenter}>
          {role !== 'listener' ? (
            <TouchableOpacity onPress={toggleMute} style={[styles.mainBtn, isMuted && styles.mainBtnActive]}>
              <MaterialIcons name={isMuted ? 'mic-off' : 'mic'} size={28} color={isMuted ? '#000' : '#fff'} />
            </TouchableOpacity>
          ) : !isHost ? (
            <TouchableOpacity onPress={handleHandRaise} style={styles.mainBtn}>
              <MaterialIcons name="pan-tool" size={24} color="#fff" />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Right Actions */}
        <View style={styles.actionsGroup}>
          <TouchableOpacity onPress={toggleSpeaker} style={[styles.actionBtn, isSpeakerOn && styles.actionBtnActive]}>
            <MaterialIcons name={isSpeakerOn ? 'volume-up' : 'volume-off'} size={24} color={isSpeakerOn ? '#000' : '#fff'} />
          </TouchableOpacity>
          {role !== 'listener' && !isHost && (
            <TouchableOpacity onPress={() => changeRole('listener')} style={styles.actionBtn}>
              <MaterialIcons name="arrow-downward" size={24} color="#fff" />
            </TouchableOpacity>
          )}
          {/* LEAVE BUTTON — always visible */}
          <TouchableOpacity 
            onPress={() => { 
              socket?.emit('voice:leave', { roomId: id });
              leaveCall(); 
              router.back(); 
            }} 
            style={styles.leaveBtn}
          >
            <MaterialIcons name="call-end" size={22} color="#fff" />
          </TouchableOpacity>
        </View>

      </View>

      {/* Soundboard Bottom Sheet */}
      <ModalWrapper visible={isSoundboardOpen} title="Soundboard" onClose={() => setIsSoundboardOpen(false)}>
        <View style={styles.soundboardGrid}>
          {SOUNDBOARD_SOUNDS.map(sound => (
            <TouchableOpacity key={sound.id} style={styles.soundBtn} onPress={() => playSound(sound.id)}>
              <View style={styles.soundIconContainer}>
                <FontAwesome5 name={sound.icon} size={24} color="#3b82f6" />
              </View>
              <Text style={styles.soundText}>{sound.name}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ModalWrapper>

      {/* Gift Bottom Sheet */}
      <ModalWrapper
        visible={isGiftSheetOpen}
        title="Send a Gift"
        onClose={() => {
          setIsGiftSheetOpen(false);
          setSelectedReceiver(null);
        }}
      >
        {!selectedReceiver ? (
          <>
            <Text style={styles.sectionTitle}>Select Receiver</Text>
            <FlatList
              data={stageParticipants.filter(p => p.userId !== currentUser?._id)}
              horizontal
              keyExtractor={item => item.userId}
              contentContainerStyle={{ gap: 16, marginBottom: 20 }}
              renderItem={({ item }) => (
                <TouchableOpacity style={styles.receiverBtn} onPress={() => setSelectedReceiver(item.userId)}>
                  {renderAvatar(item, 50)}
                  <Text style={styles.userNameSmall} numberOfLines={1}>{item.userName}</Text>
                </TouchableOpacity>
              )}
              ListEmptyComponent={<Text style={styles.soundText}>No one on stage to send gifts to.</Text>}
            />
          </>
        ) : (
          <>
            <Text style={styles.sectionTitle}>Select Gift</Text>
            <View style={styles.soundboardGrid}>
              {GIFTS.map(gift => (
                <TouchableOpacity key={gift.id} style={styles.soundBtn} onPress={() => sendGift(gift.id)}>
                  <View style={[styles.soundIconContainer, { backgroundColor: 'rgba(234,179,8,0.1)' }]}>
                    <Text style={{ fontSize: 28 }}>{gift.emoji}</Text>
                  </View>
                  <Text style={styles.soundText}>{gift.name}</Text>
                  <Text style={[styles.soundText, { color: '#eab308' }]}>{gift.price} Coins</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setSelectedReceiver(null)}>
              <Text style={styles.cancelBtnText}>Back</Text>
            </TouchableOpacity>
          </>
        )}
      </ModalWrapper>

      {/* Games & Media Bottom Sheet */}
      <ModalWrapper visible={isGamesSheetOpen} title="Games & Media" onClose={() => setIsGamesSheetOpen(false)}>
        <View style={styles.soundboardGrid}>
          <TouchableOpacity style={styles.soundBtn} onPress={() => { setIsGamesSheetOpen(false); setActiveGame('ludo'); }}>
            <View style={[styles.soundIconContainer, { backgroundColor: 'rgba(239,68,68,0.1)' }]}>
              <MaterialIcons name="casino" size={28} color="#ef4444" />
            </View>
            <Text style={styles.soundText}>Start Ludo</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.soundBtn} onPress={() => { setIsGamesSheetOpen(false); setActiveMedia('surfing'); }}>
            <View style={[styles.soundIconContainer, { backgroundColor: 'rgba(59,130,246,0.1)' }]}>
              <MaterialIcons name="explore" size={28} color="#3b82f6" />
            </View>
            <Text style={styles.soundText}>Start Surfing</Text>
          </TouchableOpacity>
        </View>
      </ModalWrapper>

      {/* Host Analytics Bottom Sheet */}
      <ModalWrapper visible={isAnalyticsOpen} title="Host Analytics" onClose={() => setIsAnalyticsOpen(false)}>
        <View style={{ backgroundColor: 'rgba(255,255,255,0.05)', padding: 16, borderRadius: 12, marginBottom: 20 }}>
          <Text style={{ color: '#94a3b8', fontSize: 14 }}>Peak Participants</Text>
          <Text style={{ color: '#fff', fontSize: 24, fontWeight: 'bold', marginTop: 4 }}>
            {peakParticipants.current}
          </Text>
        </View>
      </ModalWrapper>

      {/* Game / Media Overlays */}
      {activeGame === 'ludo' && (
        <LudoGameOverlay onClose={() => setActiveGame(null)} socket={socket} roomId={id} currentUser={currentUser} fullList={fullList} />
      )}
      {activeMedia === 'surfing' && (
        <MediaSurfingOverlay onClose={() => setActiveMedia(null)} socket={socket} roomId={id} />
      )}

      {/* Participant Touch RBAC Action Sheet Modal */}
      <ModalWrapper
        visible={!!selectedUserForRbac}
        title={selectedUserForRbac?.userName || 'Participant Options'}
        subtitle={selectedUserForRbac?.role ? `Current Role: ${selectedUserForRbac.role.toUpperCase()}` : ''}
        onClose={() => setSelectedUserForRbac(null)}
        position="bottom"
      >
        {selectedUserForRbac && (
          <View style={{ gap: 12, paddingVertical: 8 }}>
            <View style={{ alignItems: 'center', marginBottom: 12 }}>
              {renderAvatar(selectedUserForRbac, 64)}
              <Text style={{ color: '#fff', fontSize: 18, fontWeight: 'bold', marginTop: 8 }}>
                {selectedUserForRbac.userName}
              </Text>
              <Text style={{ color: selectedUserForRbac.role === 'host' ? '#f59e0b' : '#3b82f6', fontSize: 13, fontWeight: 'bold', marginTop: 2 }}>
                {selectedUserForRbac.role === 'host' ? '👑 Room Host' : selectedUserForRbac.role === 'speaker' ? '🎙️ Stage Speaker' : '🎧 Audience Listener'}
              </Text>
            </View>

            {/* View Public Profile Button */}
            <TouchableOpacity
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(99,102,241,0.15)', padding: 14, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(99,102,241,0.3)' }}
              onPress={() => {
                const target = selectedUserForRbac;
                setSelectedUserForRbac(null);
                setTimeout(() => {
                  navigateToProfile(
                    {
                      userId: target.userId,
                      _id: target.userId === 'me' ? currentUser?._id : target.userId,
                      name: target.userName,
                      handle: target.handle,
                    },
                    { rootStack: true }
                  );
                }, 50);
              }}
            >
              <MaterialIcons name="person" size={20} color="#818cf8" />
              <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 14 }}>View Public Profile</Text>
            </TouchableOpacity>

            {/* Send Gift Button */}
            <TouchableOpacity
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(234,179,8,0.15)', padding: 14, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(234,179,8,0.3)' }}
              onPress={() => {
                const targetId = selectedUserForRbac.userId;
                setSelectedUserForRbac(null);
                setSelectedReceiver(targetId);
                setIsGiftSheetOpen(true);
              }}
            >
              <FontAwesome5 name="gift" size={18} color="#eab308" />
              <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 14 }}>Send Gift to {selectedUserForRbac.userName}</Text>
            </TouchableOpacity>

            {/* Mute Microphone - Host/Co-Host (never mute host/self) */}
            {(role === 'host' || role === 'co-host') && selectedUserForRbac.userId !== (currentUser?._id || 'me') && selectedUserForRbac.role !== 'host' && (
              <TouchableOpacity
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(255,255,255,0.08)', padding: 14, borderRadius: 14 }}
                onPress={() => {
                  const targetId = selectedUserForRbac.userId;
                  const newMute = !selectedUserForRbac.isMuted;
                  updateParticipantMute(targetId, newMute);
                  socket?.emit('voice-room:mute-user', { roomId: id, targetUserId: targetId, isMuted: newMute });
                  socket?.emit('voice-channel:toggle-mute-user', { roomId: id, targetUserId: targetId, isMuted: newMute });
                  socket?.emit('voice:participant-muted', { channelId: id, targetUserId: targetId, isMuted: newMute });
                  setSelectedUserForRbac(null);
                }}
              >
                <MaterialIcons name={selectedUserForRbac.isMuted ? "mic" : "mic-off"} size={22} color={selectedUserForRbac.isMuted ? "#22c55e" : "#ef4444"} />
                <Text style={{ color: '#fff', fontWeight: '600', fontSize: 14 }}>
                  {selectedUserForRbac.isMuted ? 'Unmute Microphone' : 'Mute Microphone'}
                </Text>
              </TouchableOpacity>
            )}

            {/* Promote / Demote Role - Host/Co-Host (never demote host/self) */}
            {(role === 'host' || role === 'co-host') && selectedUserForRbac.userId !== (currentUser?._id || 'me') && selectedUserForRbac.role !== 'host' && (
              <TouchableOpacity
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(59,130,246,0.15)', padding: 14, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(59,130,246,0.3)' }}
                onPress={() => {
                  const targetId = selectedUserForRbac.userId;
                  const nextRole = selectedUserForRbac.role === 'speaker' ? 'listener' : 'speaker';
                  updateParticipantRole(targetId, nextRole);
                  socket?.emit('voice:update-role', { channelId: id, targetUserId: targetId, newRole: nextRole });
                  setSelectedUserForRbac(null);
                }}
              >
                <MaterialIcons name="record-voice-over" size={22} color="#3b82f6" />
                <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 14 }}>
                  {selectedUserForRbac.role === 'speaker' ? 'Demote to Listener' : 'Promote to Speaker Stage'}
                </Text>
              </TouchableOpacity>
            )}

            {/* Kick User - Host/Co-Host */}
            {(role === 'host' || role === 'co-host') && selectedUserForRbac.role !== 'host' && (
              <TouchableOpacity
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(239,68,68,0.15)', padding: 14, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)' }}
                onPress={() => {
                  const targetId = selectedUserForRbac.userId;
                  kickParticipant(targetId);
                  socket?.emit('voice-room:kick-user', { roomId: id, targetUserId: targetId });
                  socket?.emit('voice-channel:kick-user', { roomId: id, targetUserId: targetId });
                  setSelectedUserForRbac(null);
                }}
              >
                <MaterialIcons name="person-remove" size={22} color="#ef4444" />
                <Text style={{ color: '#ef4444', fontWeight: 'bold', fontSize: 14 }}>Kick from Voice Room</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </ModalWrapper>

      {/* PreJoin Audio Check Modal */}
      <PreJoinModal
        visible={isPreJoinOpen}
        roomName={roomName}
        initialRole={role}
        onJoin={handlePreJoinConfirm}
        onCancel={() => {
          setIsPreJoinOpen(false);
          router.back();
        }}
      />

      {/* Admin Moderation Panel Modal */}
      <AdminModerationModal
        visible={isAdminModalOpen}
        roomId={id}
        participants={fullList}
        onClose={() => setIsAdminModalOpen(false)}
        onMuteUser={(userId, muted) => {
          updateParticipantMute(userId, muted);
          socket?.emit('voice-room:mute-user', { roomId: id, targetUserId: userId, isMuted: muted });
          socket?.emit('voice-channel:toggle-mute-user', { roomId: id, targetUserId: userId, isMuted: muted });
          socket?.emit('voice:participant-muted', { channelId: id, targetUserId: userId, isMuted: muted });
        }}
        onKickUser={(userId) => {
          kickParticipant(userId);
          socket?.emit('voice-room:kick-user', { roomId: id, targetUserId: userId });
          socket?.emit('voice-channel:kick-user', { roomId: id, targetUserId: userId });
        }}
        onChangeRole={(userId, newRole) => {
          updateParticipantRole(userId, newRole as any);
          socket?.emit('voice:update-role', { channelId: id, targetUserId: userId, newRole });
        }}
        onBanUser={async (userId) => {
          kickParticipant(userId);
          socket?.emit('voice-room:kick-user', { roomId: id, targetUserId: userId });
          try {
            await axiosClient.post(`/voice-channels/${id}/moderate`, { action: 'ban', targetUserId: userId });
          } catch {}
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#090d16' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 36) + 10 : 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
    backgroundColor: '#090d16',
    zIndex: 10
  },
  headerBtn: { justifyContent: 'center', alignItems: 'center' },
  headerTitleContainer: { alignItems: 'center' },
  headerTitle: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  headerSubtitle: { color: '#94a3b8', fontSize: 11, marginTop: 1 },
  
  content: { flex: 1, padding: 12 },
  sectionTitle: { color: '#94a3b8', fontSize: 13, fontWeight: '600', marginBottom: 10, marginTop: 4 },
  
  stageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 20, justifyContent: 'center' },
  stageItem: { alignItems: 'center', width: 85 },
  
  audienceRow: { justifyContent: 'flex-start', gap: 12, marginBottom: 14 },
  audienceItem: { alignItems: 'center', width: 65 },

  avatarContainer: { backgroundColor: '#1e293b', justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#3b82f6' },
  avatarText: { color: '#fff', fontWeight: 'bold' },
  mutedBadge: { position: 'absolute', bottom: -4, right: -4, backgroundColor: '#ef4444', borderRadius: 10, padding: 2, borderWidth: 2, borderColor: '#090d16' },
  
  userName: { color: '#f8fafc', fontSize: 12, fontWeight: '500', marginTop: 6, textAlign: 'center' },
  userNameSmall: { color: '#cbd5e1', fontSize: 10, marginTop: 3, textAlign: 'center' },
  roleText: { color: '#3b82f6', fontSize: 10, fontWeight: 'bold', marginTop: 1, textTransform: 'capitalize' },

  bottomControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 8,
    paddingBottom: Platform.OS === 'android' ? 16 : 28,
    paddingTop: 10,
    backgroundColor: '#0f1524',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)'
  },
  actionsGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionsGroupCenter: { alignItems: 'center', justifyContent: 'center', marginHorizontal: 2 },
  
  actionBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center' },
  actionBtnActive: { backgroundColor: '#f8fafc' },
  mainBtn: { width: 54, height: 54, borderRadius: 27, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center', alignItems: 'center' },
  mainBtnActive: { backgroundColor: '#f8fafc' },

  modalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  bottomSheet: { backgroundColor: '#1e293b', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 40 },
  sheetHandle: { width: 40, height: 4, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  sheetTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold', marginBottom: 20 },
  soundboardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, justifyContent: 'space-around' },
  soundBtn: { alignItems: 'center', gap: 8, width: 70 },
  soundIconContainer: { width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(59,130,246,0.1)', justifyContent: 'center', alignItems: 'center' },
  soundText: { color: '#cbd5e1', fontSize: 12 },

  soundPlayingBanner: { position: 'absolute', top: 100, alignSelf: 'center', backgroundColor: '#3b82f6', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, zIndex: 100 },
  soundPlayingText: { color: '#fff', fontSize: 14, fontWeight: '500' },

  giftOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', alignItems: 'center', zIndex: 999 },
  giftEmoji: { fontSize: 120, marginBottom: 20 },
  giftText: { color: '#fff', fontSize: 24, fontWeight: 'bold' },
  
  receiverBtn: { alignItems: 'center', width: 70 },
  cancelBtn: { marginTop: 24, padding: 12, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 8, alignItems: 'center' },
  cancelBtnText: { color: '#fff', fontWeight: 'bold' },
  
  fullScreenOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15,21,36,0.97)', padding: 24, justifyContent: 'center', zIndex: 9999, elevation: 999 },
  overlayTitle: { color: '#fff', fontSize: 24, fontWeight: 'bold', marginBottom: 16, textAlign: 'center' },
  primaryBtn: { backgroundColor: '#3b82f6', padding: 14, borderRadius: 8, alignItems: 'center', marginBottom: 12 },
  leaveBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#ef4444', justifyContent: 'center', alignItems: 'center' },
  
  pendingBanner: { backgroundColor: 'rgba(234,179,8,0.2)', borderWidth: 1, borderColor: 'rgba(234,179,8,0.4)', padding: 12, marginHorizontal: 16, marginTop: 8, borderRadius: 12 },
  pendingText: { color: '#fef08a', fontSize: 13, fontWeight: 'bold', marginBottom: 6 },
  pendingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(0,0,0,0.3)', padding: 8, borderRadius: 8, marginTop: 4 },
  pendingName: { color: '#fff', fontSize: 12, fontWeight: '600', flex: 1 },
  approveBtn: { backgroundColor: '#16a34a', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 6 },
  approveText: { color: '#fff', fontSize: 11, fontWeight: 'bold' },

  toastBanner: { position: 'absolute', top: 60, left: 20, right: 20, backgroundColor: '#1e293b', borderLeftWidth: 4, borderLeftColor: '#3b82f6', padding: 14, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 6, elevation: 8, zIndex: 9999 },
  toastText: { color: '#fff', fontSize: 13, fontWeight: '600', flex: 1 },

  modalAlertOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalAlertCard: { width: '100%', maxWidth: 360, backgroundColor: '#1e293b', borderRadius: 20, padding: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.5, shadowRadius: 15, elevation: 10 },
  modalAlertTitle: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  modalAlertSubtitle: { color: '#94a3b8', fontSize: 13, marginTop: 2 },
  handIconBadge: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(234,179,8,0.15)', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(234,179,8,0.3)' },
  modalAlertBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});

const LUDO_TRACK_LENGTH = 24;
const LUDO_COLOR_ORDER = ['red', 'blue', 'green', 'yellow'] as const;
type LudoColor = typeof LUDO_COLOR_ORDER[number];
const LUDO_COLOR_HEX: Record<LudoColor, string> = { red: '#ef4444', blue: '#3b82f6', green: '#22c55e', yellow: '#eab308' };

function LudoGameOverlay({ onClose, socket, roomId, currentUser, fullList }: { onClose: () => void, socket: any, roomId: string, currentUser: any, fullList: any[] }) {
  const [gameState, setGameState] = useState('Waiting for players to join...');
  const [diceRoll, setDiceRoll] = useState<number | null>(null);
  const [positions, setPositions] = useState<Record<LudoColor, number>>({ red: 0, blue: 0, green: 0, yellow: 0 });
  const [turnColor, setTurnColor] = useState<LudoColor>('red');
  const [joined, setJoined] = useState(false);
  const [winner, setWinner] = useState<LudoColor | null>(null);
  const processedMoveIds = useRef<Set<string>>(new Set());

  // Deterministic color assignment shared by every client watching the same room
  const playerColors = useMemo(() => {
    const uids = Array.from(new Set(fullList.map(p => p.userId).filter(Boolean))).sort();
    const map: Record<string, LudoColor> = {};
    uids.slice(0, 4).forEach((uid, idx) => { map[uid] = LUDO_COLOR_ORDER[idx]; });
    return map;
  }, [fullList]);

  const myId = currentUser?._id || 'me';
  const myColor = playerColors[myId];
  const isMyTurn = joined && !winner && myColor === turnColor;

  const applyMove = useCallback((color: LudoColor, roll: number, moveId: string) => {
    if (processedMoveIds.current.has(moveId)) return;
    processedMoveIds.current.add(moveId);

    setDiceRoll(roll);
    setPositions(prev => {
      const next = prev[color] + roll;
      if (next > LUDO_TRACK_LENGTH - 1) {
        setGameState(`${color} rolled a ${roll} but needs an exact number to finish — turn passes.`);
        return prev;
      }
      if (next === LUDO_TRACK_LENGTH - 1) {
        setWinner(color);
        setGameState(`${color.toUpperCase()} wins the game! 🎉`);
      } else {
        setGameState(`${color} rolled a ${roll}.`);
      }
      return { ...prev, [color]: next };
    });

    setTurnColor(prevTurn => {
      const idx = LUDO_COLOR_ORDER.indexOf(prevTurn);
      return LUDO_COLOR_ORDER[(idx + 1) % LUDO_COLOR_ORDER.length];
    });
  }, []);

  useEffect(() => {
    if (!socket) return;

    // Real backend contract (verified against voiceChannelHandlers.js): the room
    // broadcasts 'game:started' {startedBy, gameType} and 'game:move-made' {userId, moveData}
    const onGameStarted = (data: { gameType?: string }) => {
      if (data?.gameType && data.gameType !== 'ludo') return;
      setJoined(true);
    };
    const onMoveMade = (data: { userId: string; moveData?: { color: LudoColor; roll: number; moveId: string } }) => {
      const move = data?.moveData;
      if (!move?.color || !move?.moveId) return;
      applyMove(move.color, move.roll, move.moveId);
    };

    socket.on('game:started', onGameStarted);
    socket.on('game:move-made', onMoveMade);

    return () => {
      socket.off('game:started', onGameStarted);
      socket.off('game:move-made', onMoveMade);
    };
  }, [socket, applyMove]);

  const startGame = () => {
    setJoined(true);
    setGameState(myColor ? `You are playing ${myColor}. Waiting for red to roll.` : 'Spectating — table is full.');
    socket?.emit('game:start', { roomId, gameType: 'ludo' });
  };

  const rollDice = () => {
    if (!isMyTurn) return;
    const roll = Math.floor(Math.random() * 6) + 1;
    const moveId = `${myId}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    applyMove(myColor, roll, moveId);
    socket?.emit('game:move', { roomId, moveData: { color: myColor, roll, moveId } });
  };

  const renderTrack = () => {
    const cells = Array.from({ length: LUDO_TRACK_LENGTH });
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: 280, alignSelf: 'center', backgroundColor: '#1e293b', padding: 8, borderRadius: 12 }}>
        {cells.map((_, i) => (
          <View key={i} style={{ width: 45, height: 45, margin: 3, backgroundColor: i === LUDO_TRACK_LENGTH - 1 ? '#0f172a' : '#334155', borderRadius: 8, justifyContent: 'center', alignItems: 'center' }}>
             <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: '100%', height: '100%', padding: 4 }}>
                {LUDO_COLOR_ORDER.filter(c => positions[c] === i).map(c => (
                  <View key={c} style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: LUDO_COLOR_HEX[c], margin: 2 }} />
                ))}
             </View>
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={styles.fullScreenOverlay}>
      <Text style={styles.overlayTitle}>Ludo Party</Text>
      <Text style={{color: '#94a3b8', marginBottom: 8, textAlign: 'center'}}>{gameState}</Text>
      {joined && !winner && (
        <Text style={{ color: LUDO_COLOR_HEX[turnColor], fontWeight: 'bold', marginBottom: 12, textAlign: 'center' }}>
          {isMyTurn ? "Your turn!" : `${turnColor}'s turn`}
        </Text>
      )}

      {renderTrack()}

      <View style={{ alignItems: 'center', marginTop: 24, marginBottom: 24 }}>
        {diceRoll ? (
          <View style={{ width: 60, height: 60, backgroundColor: '#f8fafc', borderRadius: 12, justifyContent: 'center', alignItems: 'center' }}>
            <Text style={{ fontSize: 32, fontWeight: 'bold', color: '#0f1524' }}>{diceRoll}</Text>
          </View>
        ) : (
          <View style={{ width: 60, height: 60, backgroundColor: '#334155', borderRadius: 12 }} />
        )}
      </View>

      {!joined ? (
        <TouchableOpacity style={styles.primaryBtn} onPress={startGame}><Text style={{color: '#fff', fontWeight: 'bold'}}>Join Game</Text></TouchableOpacity>
      ) : (
        <TouchableOpacity style={[styles.primaryBtn, !isMyTurn && { opacity: 0.4 }]} onPress={rollDice} disabled={!isMyTurn}>
          <Text style={{color: '#fff', fontWeight: 'bold'}}>Roll Dice</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity style={styles.cancelBtn} onPress={onClose}><Text style={styles.cancelBtnText}>Leave Table</Text></TouchableOpacity>
    </View>
  );
}

function MediaSurfingOverlay({ onClose, socket, roomId }: { onClose: () => void, socket: any, roomId: string }) {
  const [url, setUrl] = useState('https://m.youtube.com');
  const [syncedUrl, setSyncedUrl] = useState('https://m.youtube.com');
  const [inputUrl, setInputUrl] = useState('');

  const QUICK_LINKS = [
    { label: 'YouTube', icon: '▶️', url: 'https://m.youtube.com' },
    { label: 'SoundCloud', icon: '🎵', url: 'https://m.soundcloud.com' },
    { label: 'Spotify', icon: '🎧', url: 'https://open.spotify.com' },
    { label: 'Twitch', icon: '🎮', url: 'https://m.twitch.tv' },
  ];

  useEffect(() => {
    if (!socket) return;

    // Real backend contract: 'media:surfing-started' {startedBy, url} on session start,
    // 'media:url-synced' {syncedBy, url} on subsequent syncs (verified against voiceChannelHandlers.js)
    const onMediaStarted = (data: any) => setSyncedUrl(data.url || 'https://m.youtube.com');
    const onUrlSynced = (data: any) => setSyncedUrl(data.url);

    socket.on('media:surfing-started', onMediaStarted);
    socket.on('media:url-synced', onUrlSynced);

    return () => {
      socket.off('media:surfing-started', onMediaStarted);
      socket.off('media:url-synced', onUrlSynced);
    };
  }, [socket]);

  const hasStartedRef = useRef(false);
  const navigateTo = (targetUrl: string) => {
    setSyncedUrl(targetUrl);
    setUrl(targetUrl);
    if (!hasStartedRef.current) {
      hasStartedRef.current = true;
      socket?.emit('media:start-surfing', { roomId, url: targetUrl });
    } else {
      socket?.emit('media:sync-url', { roomId, url: targetUrl });
    }
  };

  const handleCustomUrl = () => {
    if (!inputUrl.trim()) return;
    let finalUrl = inputUrl.trim();
    if (!finalUrl.startsWith('http')) finalUrl = 'https://' + finalUrl;
    navigateTo(finalUrl);
    setInputUrl('');
  };

  return (
    <View style={styles.fullScreenOverlay}>
      {/* Header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <Text style={styles.overlayTitle}>Media Surfing</Text>
        <TouchableOpacity onPress={onClose} style={{ padding: 8 }}>
          <MaterialIcons name="close" size={24} color="#fff" />
        </TouchableOpacity>
      </View>

      {/* Quick Links */}
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
        {QUICK_LINKS.map((ql) => (
          <TouchableOpacity
            key={ql.label}
            onPress={() => navigateTo(ql.url)}
            style={{ flex: 1, backgroundColor: syncedUrl === ql.url ? '#3b82f6' : 'rgba(255,255,255,0.1)', borderRadius: 10, padding: 8, alignItems: 'center', gap: 4 }}
          >
            <Text style={{ fontSize: 18 }}>{ql.icon}</Text>
            <Text style={{ color: '#fff', fontSize: 10, fontWeight: '600' }}>{ql.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Custom URL Input */}
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 10, paddingHorizontal: 12, alignItems: 'center' }}>
        <MaterialIcons name="link" size={18} color="#94a3b8" />
        <TextInput
          value={inputUrl}
          onChangeText={setInputUrl}
          placeholder="Enter URL or search YouTube..."
          placeholderTextColor="#64748b"
          style={{ flex: 1, color: '#fff', paddingVertical: 10, fontSize: 13 }}
          autoCapitalize="none"
          keyboardType="url"
          returnKeyType="go"
          onSubmitEditing={handleCustomUrl}
        />
        <TouchableOpacity onPress={handleCustomUrl}>
          <MaterialIcons name="arrow-forward" size={20} color="#3b82f6" />
        </TouchableOpacity>
      </View>

      {/* WebView */}
      <View style={{ flex: 1, backgroundColor: 'white', borderRadius: 12, overflow: 'hidden', marginBottom: 12 }}>
        <WebView
          source={{ uri: syncedUrl }}
          style={{ flex: 1 }}
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction={false}
          onNavigationStateChange={(state) => {
            if (state.url && state.url !== syncedUrl) {
              navigateTo(state.url);
            }
          }}
        />
      </View>

      {/* Sync button */}
      <TouchableOpacity
        style={[styles.primaryBtn, { flexDirection: 'row', justifyContent: 'center', gap: 8 }]}
        onPress={() => navigateTo(syncedUrl)}
      >
        <MaterialIcons name="group" size={18} color="#fff" />
        <Text style={{ color: '#fff', fontWeight: 'bold' }}>Sync with Everyone</Text>
      </TouchableOpacity>
    </View>
  );
}

const SPATIAL_MAX_DISTANCE = 450;

function applySpatialAudioAttenuation(
  participants: any[],
  positions: Record<string, { x: number; y: number }>,
  myId: string,
  myPos: { x: number; y: number }
) {
  participants.forEach((p) => {
    if (p.userId === myId || !p.stream || typeof p.stream.getAudioTracks !== 'function') {
      return;
    }
    const pPos = positions[p.userId];
    if (!pPos) return;
    const dx = pPos.x - myPos.x;
    const dy = pPos.y - myPos.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const shouldMute = dist >= SPATIAL_MAX_DISTANCE;
    const vol = shouldMute ? 0 : Math.max(0, 1 - dist / SPATIAL_MAX_DISTANCE);
    try {
      p.stream.getAudioTracks().forEach((track: any) => {
        if (typeof track._setVolume === 'function') track._setVolume(vol);
        track.enabled = !shouldMute;
      });
    } catch (e) {
      console.warn('[SpatialRoomView] Failed to apply audio attenuation:', e);
    }
  });
}

function SpatialRoomView({ fullList, socket, roomId, currentUser, renderAvatar }: { fullList: any[], socket: any, roomId: string, currentUser: any, renderAvatar: (p: any, size?: number) => React.ReactNode }) {
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});

  useEffect(() => {
    if (!socket) return;
    const handleMoveMade = (data: { userId: string; x: number; y: number; channelId?: string; roomId?: string }) => {
      if (data?.channelId && data.channelId !== roomId) return;
      if (data?.roomId && data.roomId !== roomId) return;
      if (!data?.userId) return;
      setPositions(prev => ({
        ...prev,
        [data.userId]: { x: data.x, y: data.y }
      }));
    };
    socket.on('spatial:move-made', handleMoveMade);
    return () => {
      socket.off('spatial:move-made', handleMoveMade);
    };
  }, [socket, roomId]);

  // Initial position distribution — use functional update to avoid reading stale `positions`
  useEffect(() => {
    setPositions(prev => {
      const newPos = { ...prev };
      let changed = false;
      fullList.forEach((p, idx) => {
        if (!newPos[p.userId]) {
          newPos[p.userId] = { x: 40 + (idx % 3) * 90, y: 60 + Math.floor(idx / 3) * 90 };
          changed = true;
        }
      });
      return changed ? newPos : prev;
    });
  }, [fullList]);

  const myId = currentUser?._id || 'me';
  const myPos = positions[myId] || { x: 40, y: 60 };

  const MAX_DISTANCE = SPATIAL_MAX_DISTANCE;

  useEffect(() => {
    applySpatialAudioAttenuation(fullList, positions, myId, myPos);
  }, [fullList, positions, myId, myPos.x, myPos.y]);

  return (
    <View style={{ flex: 1, backgroundColor: '#0b0f19', borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(108, 92, 231, 0.3)', position: 'relative' }}>
      {/* Euler Spatial Header Tag */}
      <View style={{ position: 'absolute', top: 12, left: 12, zIndex: 10, backgroundColor: 'rgba(15, 23, 42, 0.85)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(234, 179, 8, 0.3)', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <FontAwesome5 name="compass" size={12} color="#eab308" />
        <Text style={{ color: '#fff', fontSize: 11, fontWeight: 'bold' }}>Euler Spatial Radar</Text>
      </View>

      {/* Hearing range circles around My Avatar */}
      <View style={{ position: 'absolute', left: myPos.x - 70, top: myPos.y - 70, width: 200, height: 200, borderRadius: 100, borderWidth: 1, borderColor: 'rgba(99, 102, 241, 0.35)', borderStyle: 'dashed', pointerEvents: 'none' }} />
      <View style={{ position: 'absolute', left: myPos.x - 130, top: myPos.y - 130, width: 320, height: 320, borderRadius: 160, borderWidth: 1, borderColor: 'rgba(99, 102, 241, 0.15)', borderStyle: 'dashed', pointerEvents: 'none' }} />

      {fullList.map(p => {
        const pPos = positions[p.userId] || { x: 0, y: 0 };
        const dx = pPos.x - myPos.x;
        const dy = pPos.y - myPos.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        // Linear volume falloff: 100% at 0px, 0% at MAX_DISTANCE
        const gain = p.userId === myId ? 100 : Math.max(0, Math.min(100, Math.round((1 - dist / MAX_DISTANCE) * 100)));

        return (
          <DraggableAvatar 
            key={p.userId} 
            participant={p} 
            isMe={p.userId === myId}
            position={pPos}
            distance={Math.round(dist)}
            gain={gain}
            onMove={(x, y) => {
              // Update local position immediately for real-time distance recalculation
              setPositions(prev => ({ ...prev, [myId]: { x, y } }));
              if (socket) {
                socket.emit('spatial:move', { roomId, x, y, userId: myId });
              }
            }}
            renderAvatar={renderAvatar}
          />
        );
      })}
    </View>
  );
}

function DraggableAvatar({ participant, isMe, position, distance, gain, onMove, renderAvatar }: { participant: any, isMe: boolean, position: {x: number, y: number}, distance: number, gain: number, onMove: (x: number, y: number) => void, renderAvatar: (p: any, size?: number) => React.ReactNode }) {
  const pan = useRef(new Animated.ValueXY({ x: position.x, y: position.y })).current;
  
  // Sync when position prop changes from remote
  useEffect(() => {
    if (!isMe) {
      Animated.spring(pan, {
        toValue: { x: position.x, y: position.y },
        useNativeDriver: false,
      }).start();
    }
  }, [position.x, position.y, isMe]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => isMe,
      onMoveShouldSetPanResponder: () => isMe,
      onPanResponderGrant: () => {
        pan.setOffset({
          x: (pan.x as any)._value,
          y: (pan.y as any)._value
        });
        pan.setValue({ x: 0, y: 0 });
      },
      onPanResponderMove: Animated.event(
        [null, { dx: pan.x, dy: pan.y }],
        { useNativeDriver: false }
      ),
      onPanResponderRelease: (e, gesture) => {
        pan.flattenOffset();
        const newX = (pan.x as any)._value;
        const newY = (pan.y as any)._value;
        onMove(newX, newY);
      }
    })
  ).current;

  return (
    <Animated.View
      {...(isMe ? panResponder.panHandlers : {})}
      style={[
        {
          position: 'absolute',
          transform: [{ translateX: pan.x }, { translateY: pan.y }],
          alignItems: 'center',
          width: 90,
          zIndex: isMe ? 100 : 1
        }
      ]}
    >
      {renderAvatar(participant, 50)}
      <Text style={styles.userNameSmall} numberOfLines={1}>{participant.userName}</Text>
      {!isMe && (
        <View style={{ backgroundColor: 'rgba(15, 23, 42, 0.85)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, marginTop: 2, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }}>
          <Text style={{ color: '#94a3b8', fontSize: 9, fontWeight: 'bold' }}>{distance}px • {gain}% vol</Text>
        </View>
      )}
    </Animated.View>
  );
}

