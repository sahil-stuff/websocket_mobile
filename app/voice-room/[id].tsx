import React, { useEffect, useState, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, Platform, StatusBar, Image, FlatList, Animated, Modal, Easing, Dimensions, PanResponder, TextInput } from 'react-native';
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
    role
  } = useCallManager(id, 'audio', true, initialRole);

  const socket = socketClient.getSocket();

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
  const peakParticipants = useRef(0);

  useEffect(() => {
    if (id && callStatus === 'idle') {
      joinCall(id);
    }
    // joinCall is stable (useCallback) so it's safe in deps
  }, [id, callStatus, joinCall]);

  useEffect(() => {
    if (callStatus === 'ended' || callStatus === 'failed') {
      const timer = setTimeout(() => router.back(), 2000);
      return () => clearTimeout(timer);
    }
  }, [callStatus, router]);

  // Reaction & Soundboard Socket Listeners
  useEffect(() => {
    if (!socket) return;

    const handleReaction = (data: { emoji: string; from: string }) => {
      triggerReaction(data.emoji);
    };

    const handleSoundPlayed = async (data: { soundId: string; by: string }) => {
      setPlayingSound(data.soundId);
      try {
        const { sound } = await Audio.Sound.createAsync(
          { uri: 'https://actions.google.com/sounds/v1/alarms/beep_short.ogg' }
        );
        await sound.playAsync();
      } catch (error) {
        console.warn('Error playing sound', error);
      }
      setTimeout(() => setPlayingSound(null), 2000);
    };

    const handleGiftReceived = (data: { giftId: string; from: string; to: string }) => {
      const gift = GIFTS.find(g => g.id === data.giftId) || GIFTS[0];
      setActiveGift({ ...gift, from: data.from, to: data.to });
      setTimeout(() => {
        setActiveGift(null);
      }, 4000);
    };

    socket.on('voice-room:reaction-received', handleReaction);
    socket.on('voice-room:sound-played', handleSoundPlayed);
    socket.on('voice-room:gift-received', handleGiftReceived);

    return () => {
      socket.off('voice-room:reaction-received', handleReaction);
      socket.off('voice-room:sound-played', handleSoundPlayed);
      socket.off('voice-room:gift-received', handleGiftReceived);
    };
  }, [socket]);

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
      socket.emit('voice-room:send-reaction', { emoji, from: currentUser?._id, roomId: id });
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
        to: selectedReceiver 
      });
      // Close sheet
      setIsGiftSheetOpen(false);
      setSelectedReceiver(null);
    }
  };

  // Group participants
  const allParticipants = Array.from(state.participants.values());
  
  // Add self to participants for rendering purposes
  const selfParticipant = {
    userId: currentUser?._id || 'me',
    userName: (currentUser?.name || 'You') + ' (You)',
    hasVideo: false,
    hasAudio: !isMuted,
    isMuted: isMuted,
    isVideoOff: true,
    role: role
  };

  const fullList = [...allParticipants, selfParticipant];

  useEffect(() => {
    if (fullList.length > peakParticipants.current) {
      peakParticipants.current = fullList.length;
    }
  }, [fullList.length]);

  const stageParticipants = fullList.filter(p => p.role !== 'listener');
  const audienceParticipants = fullList.filter(p => p.role === 'listener');

  const getInitials = (name: string) => name.substring(0, 2).toUpperCase();

  const renderAvatar = (p: any, size: number = 60) => (
    <View style={[styles.avatarContainer, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.avatarText, { fontSize: size / 2.5 }]}>{getInitials(p.userName)}</Text>
      {p.isMuted && (
        <View style={styles.mutedBadge}>
          <MaterialIcons name="mic-off" size={size / 4} color="#fff" />
        </View>
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0f1524" />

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
        <View style={[styles.headerBtn, { flexDirection: 'row', width: 'auto' }]}>
          <TouchableOpacity onPress={async () => {
            await Clipboard.setStringAsync(`webrtcmobile://voice-room/${id}`);
            alert('Room link copied!');
          }} style={{ padding: 8 }}>
            <Feather name="share-2" size={24} color="#fff" />
          </TouchableOpacity>
          {role === 'host' && (
            <TouchableOpacity onPress={() => setIsAnalyticsOpen(true)} style={{ padding: 8 }}>
              <MaterialIcons name="bar-chart" size={24} color="#fff" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Content */}
      <View style={styles.content}>
        {roomMode === 'SPATIAL' ? (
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
                <View key={p.userId} style={styles.stageItem}>
                  {renderAvatar(p, 70)}
                  <Text style={styles.userName} numberOfLines={1}>{p.userName}</Text>
                  <Text style={styles.roleText}>{p.role}</Text>
                </View>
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
                <View style={styles.audienceItem}>
                  {renderAvatar(item, 50)}
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4, justifyContent: 'center' }}>
                    <Text style={[styles.userNameSmall, { marginTop: 0 }]} numberOfLines={1}>{item.userName}</Text>
                  </View>
                  <View style={{ transform: [{ scale: 0.8 }], marginTop: 2, marginLeft: -8 }}>
                    <SynergyBadge score={(item as any).synergyScore || 120} />
                  </View>
                </View>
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
          ) : (
            <TouchableOpacity onPress={() => changeRole('speaker')} style={styles.mainBtn}>
              <MaterialIcons name="pan-tool" size={24} color="#fff" />
            </TouchableOpacity>
          )}
        </View>

        {/* Right Actions */}
        <View style={styles.actionsGroup}>
          <TouchableOpacity onPress={toggleSpeaker} style={[styles.actionBtn, isSpeakerOn && styles.actionBtnActive]}>
            <MaterialIcons name={isSpeakerOn ? 'volume-up' : 'volume-off'} size={24} color={isSpeakerOn ? '#000' : '#fff'} />
          </TouchableOpacity>
          {role !== 'listener' && (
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

      {/* Soundboard Bottom Sheet (Modal for simplicity) */}
      <Modal
        visible={isSoundboardOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsSoundboardOpen(false)}
      >
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setIsSoundboardOpen(false)}>
          <View style={styles.bottomSheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Soundboard</Text>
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
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Gift Bottom Sheet */}
      <Modal
        visible={isGiftSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setIsGiftSheetOpen(false);
          setSelectedReceiver(null);
        }}
      >
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => {
          setIsGiftSheetOpen(false);
          setSelectedReceiver(null);
        }}>
          <View style={styles.bottomSheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Send a Gift</Text>
            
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
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Games & Media Bottom Sheet */}
      <Modal
        visible={isGamesSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsGamesSheetOpen(false)}
      >
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setIsGamesSheetOpen(false)}>
          <View style={styles.bottomSheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Games & Media</Text>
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
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Host Analytics Bottom Sheet */}
      <Modal
        visible={isAnalyticsOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsAnalyticsOpen(false)}
      >
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setIsAnalyticsOpen(false)}>
          <View style={styles.bottomSheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Host Analytics</Text>
            
            <View style={{ backgroundColor: 'rgba(255,255,255,0.05)', padding: 16, borderRadius: 12 }}>
              <Text style={{ color: '#94a3b8', fontSize: 14 }}>Peak Participants</Text>
              <Text style={{ color: '#fff', fontSize: 24, fontWeight: 'bold', marginTop: 4 }}>
                {peakParticipants.current}
              </Text>
            </View>

            <TouchableOpacity style={styles.cancelBtn} onPress={() => setIsAnalyticsOpen(false)}>
              <Text style={styles.cancelBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Game / Media Overlays */}
      {activeGame === 'ludo' && (
        <LudoGameOverlay onClose={() => setActiveGame(null)} socket={socket} roomId={id} />
      )}
      {activeMedia === 'surfing' && (
        <MediaSurfingOverlay onClose={() => setActiveMedia(null)} socket={socket} roomId={id} />
      )}


    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#090d16' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: Platform.OS === 'android' ? 16 : 0, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  headerBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
  headerTitleContainer: { alignItems: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  headerSubtitle: { color: '#94a3b8', fontSize: 12, marginTop: 2 },
  
  content: { flex: 1, padding: 16 },
  sectionTitle: { color: '#94a3b8', fontSize: 14, fontWeight: '600', marginBottom: 12, marginTop: 8 },
  
  stageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginBottom: 24, justifyContent: 'center' },
  stageItem: { alignItems: 'center', width: 90 },
  
  audienceRow: { justifyContent: 'flex-start', gap: 16, marginBottom: 16 },
  audienceItem: { alignItems: 'center', width: 70 },

  avatarContainer: { backgroundColor: '#1e293b', justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#3b82f6' },
  avatarText: { color: '#fff', fontWeight: 'bold' },
  mutedBadge: { position: 'absolute', bottom: -4, right: -4, backgroundColor: '#ef4444', borderRadius: 10, padding: 2, borderWidth: 2, borderColor: '#090d16' },
  
  userName: { color: '#f8fafc', fontSize: 13, fontWeight: '500', marginTop: 8, textAlign: 'center' },
  userNameSmall: { color: '#cbd5e1', fontSize: 11, marginTop: 4, textAlign: 'center' },
  roleText: { color: '#3b82f6', fontSize: 11, fontWeight: 'bold', marginTop: 2, textTransform: 'capitalize' },

  bottomControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: Platform.OS === 'android' ? 24 : 34, paddingTop: 16, backgroundColor: '#0f1524', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)' },
  actionsGroup: { flexDirection: 'row', gap: 12 },
  actionsGroupCenter: { flex: 1, alignItems: 'center' },
  
  actionBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center' },
  actionBtnActive: { backgroundColor: '#f8fafc' },
  mainBtn: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center', alignItems: 'center' },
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
});

function LudoGameOverlay({ onClose, socket, roomId }: { onClose: () => void, socket: any, roomId: string }) {
  const [gameState, setGameState] = useState('Waiting to start...');
  const [diceRoll, setDiceRoll] = useState<number | null>(null);
  const [positions, setPositions] = useState({ red: 0, blue: 0, green: 0, yellow: 0 });

  useEffect(() => {
    if (!socket) return;
    
    const onGameStarted = () => setGameState('Game Started! Roll the dice.');
    const onMoveMade = (data: { roll: number }) => {
      setGameState(`Someone rolled a ${data.roll}!`);
      setDiceRoll(data.roll);
      
      const colors = ['red', 'blue', 'green', 'yellow'];
      const turn = colors[Math.floor(Math.random() * colors.length)] as keyof typeof positions;
      
      setPositions(prev => ({
        ...prev,
        [turn]: (prev[turn] + data.roll) % 20
      }));
    };
    
    socket.on('game:ludo:state', onGameStarted);
    socket.on('game:ludo:move', onMoveMade);
    
    return () => {
      socket.off('game:ludo:state', onGameStarted);
      socket.off('game:ludo:move', onMoveMade);
    };
  }, [socket]);

  const startGame = () => socket?.emit('game:ludo:state', { roomId, state: 'started', game: 'ludo' });
  const rollDice = () => {
    const roll = Math.floor(Math.random() * 6) + 1;
    socket?.emit('game:ludo:move', { roomId, roll });
  };

  const renderTrack = () => {
    const cells = Array.from({ length: 20 });
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: 280, alignSelf: 'center', backgroundColor: '#1e293b', padding: 8, borderRadius: 12 }}>
        {cells.map((_, i) => (
          <View key={i} style={{ width: 45, height: 45, margin: 3, backgroundColor: '#334155', borderRadius: 8, justifyContent: 'center', alignItems: 'center' }}>
             <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: '100%', height: '100%', padding: 4 }}>
                {positions.red === i && <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: '#ef4444', margin: 2 }} />}
                {positions.blue === i && <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: '#3b82f6', margin: 2 }} />}
                {positions.green === i && <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: '#22c55e', margin: 2 }} />}
                {positions.yellow === i && <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: '#eab308', margin: 2 }} />}
             </View>
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={styles.fullScreenOverlay}>
      <Text style={styles.overlayTitle}>Ludo Party</Text>
      <Text style={{color: '#94a3b8', marginBottom: 20, textAlign: 'center'}}>{gameState}</Text>
      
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

      <TouchableOpacity style={styles.primaryBtn} onPress={startGame}><Text style={{color: '#fff', fontWeight: 'bold'}}>Join Game</Text></TouchableOpacity>
      <TouchableOpacity style={styles.primaryBtn} onPress={rollDice}><Text style={{color: '#fff', fontWeight: 'bold'}}>Roll Dice</Text></TouchableOpacity>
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
    
    const onMediaStarted = (data: any) => setSyncedUrl(data.url || 'https://m.youtube.com');
    const onUrlSynced = (data: any) => setSyncedUrl(data.url);
    
    socket.on('voice:media:play', onMediaStarted);
    socket.on('voice:media:sync', onUrlSynced);
    
    return () => {
      socket.off('voice:media:play', onMediaStarted);
      socket.off('voice:media:sync', onUrlSynced);
    };
  }, [socket]);

  const navigateTo = (targetUrl: string) => {
    setSyncedUrl(targetUrl);
    setUrl(targetUrl);
    socket?.emit('voice:media:change', { roomId, url: targetUrl, timestamp: Date.now() });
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
              socket?.emit('voice:media:change', { roomId, url: state.url, timestamp: Date.now() });
            }
          }}
        />
      </View>

      {/* Sync button */}
      <TouchableOpacity
        style={[styles.primaryBtn, { flexDirection: 'row', justifyContent: 'center', gap: 8 }]}
        onPress={() => socket?.emit('voice:media:change', { roomId, url: syncedUrl, timestamp: Date.now() })}
      >
        <MaterialIcons name="group" size={18} color="#fff" />
        <Text style={{ color: '#fff', fontWeight: 'bold' }}>Sync with Everyone</Text>
      </TouchableOpacity>
    </View>
  );
}

function SpatialRoomView({ fullList, socket, roomId, currentUser, renderAvatar }: { fullList: any[], socket: any, roomId: string, currentUser: any, renderAvatar: (p: any, size?: number) => React.ReactNode }) {
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});

  useEffect(() => {
    if (!socket) return;
    const handleMoveMade = (data: { userId: string; x: number; y: number }) => {
      setPositions(prev => ({
        ...prev,
        [data.userId]: { x: data.x, y: data.y }
      }));
    };
    socket.on('spatial:move-made', handleMoveMade);
    return () => {
      socket.off('spatial:move-made', handleMoveMade);
    };
  }, [socket]);

  // Initial position distribution — use functional update to avoid reading stale `positions`
  useEffect(() => {
    setPositions(prev => {
      const newPos = { ...prev };
      let changed = false;
      fullList.forEach((p, idx) => {
        if (!newPos[p.userId]) {
          newPos[p.userId] = { x: 50 + (idx % 3) * 80, y: 50 + Math.floor(idx / 3) * 80 };
          changed = true;
        }
      });
      return changed ? newPos : prev;
    });
  }, [fullList]);

  return (
    <View style={{ flex: 1, backgroundColor: '#0f1524', borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', position: 'relative' }}>
      <Text style={{ position: 'absolute', top: 16, left: 16, color: '#94a3b8', fontSize: 14, fontWeight: 'bold', zIndex: 10 }}>2D Spatial Room</Text>
      {fullList.map(p => (
        <DraggableAvatar 
          key={p.userId} 
          participant={p} 
          isMe={p.userId === (currentUser?._id || 'me')}
          position={positions[p.userId] || { x: 0, y: 0 }}
          onMove={(x, y) => {
            if (socket) {
              socket.emit('spatial:move', { roomId, x, y, userId: p.userId });
            }
          }}
          renderAvatar={renderAvatar}
        />
      ))}
    </View>
  );
}

function DraggableAvatar({ participant, isMe, position, onMove, renderAvatar }: { participant: any, isMe: boolean, position: {x: number, y: number}, onMove: (x: number, y: number) => void, renderAvatar: (p: any, size?: number) => React.ReactNode }) {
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
          width: 80,
          zIndex: isMe ? 100 : 1
        }
      ]}
    >
      {renderAvatar(participant, 50)}
      <Text style={styles.userNameSmall} numberOfLines={1}>{participant.userName}</Text>
    </Animated.View>
  );
}

