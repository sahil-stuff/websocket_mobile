import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image, Animated } from 'react-native';
import { useSharedValue, useAnimatedStyle, withSpring, withTiming, runOnJS } from 'react-native-reanimated';
import { theme } from '../../theme/tokens';

interface DatingProfile {
  _id: string;
  displayName: string;
  age: number;
  gender: string;
  photos: { url: string; isPrimary: boolean }[];
  bio?: string;
  interests?: string[];
  profession?: string;
  compatibilityScore?: number;
}

interface MatchModalProps {
  profile: DatingProfile;
  onClose: () => void;
  onMessage: () => void;
}

export default function MatchModal({ profile, onClose, onMessage }: MatchModalProps) {
  const scale = useSharedValue(0);
  const opacity = useSharedValue(0);
  const heartScale = useSharedValue(0);

  React.useEffect(() => {
    scale.value = withSpring(1, { damping: 15, stiffness: 150 });
    opacity.value = withTiming(1, { duration: 200 });
    heartScale.value = withSpring(1, { damping: 10, stiffness: 100 });
  }, []);

  const animatedOverlay = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  const animatedModal = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const animatedHeart = useAnimatedStyle(() => ({
    transform: [{ scale: heartScale.value }],
  }));

  const primaryPhoto = profile.photos?.find(p => p.isPrimary) || profile.photos?.[0];

  return (
    <Animated.View style={[styles.overlay, animatedOverlay]} pointerEvents="box-none">
      <TouchableOpacity onPress={onClose} style={styles.backdrop} activeOpacity={1} />
      
      <Animated.View style={[styles.modal, animatedModal]} pointerEvents="box-none">
        {/* Heart Animation */}
        <Animated.View style={[styles.heartContainer, animatedHeart]} pointerEvents="none">
          <Text style={styles.heartEmoji}>❤️</Text>
        </Animated.View>
        
        <View style={styles.modalContent}>
          {/* Profile Photo */}
          <Image
            source={{ uri: primaryPhoto?.url || `https://api.dicebear.com/9.x/initials/png?seed=${encodeURIComponent(profile.displayName || 'Match')}` }}
            style={styles.profileImage}
            resizeMode="cover"
          />
          
          <View style={styles.infoContainer}>
            <Text style={styles.matchText}>It's a Match! 🎉</Text>
            
            <Text style={styles.nameText}>
              {profile.displayName}, {profile.age}
            </Text>
            
            {profile.compatibilityScore && (
              <View style={styles.compatibilityBadge}>
                <Text style={styles.compatibilityText}>
                  {profile.compatibilityScore}% Compatibility
                </Text>
              </View>
            )}
            
            {profile.profession && (
              <Text style={styles.professionText}>{profile.profession}</Text>
            )}
            
            <Text style={styles.subText}>
              You both liked each other. Start a conversation!
            </Text>
          </View>
          
          <View style={styles.buttonRow}>
            <TouchableOpacity
              onPress={onClose}
              style={styles.secondaryBtn}
              activeOpacity={0.8}
            >
              <Text style={styles.secondaryBtnText}>Keep Swiping</Text>
            </TouchableOpacity>
            
            <TouchableOpacity
              onPress={() => {
                onMessage();
                onClose();
              }}
              style={styles.primaryBtn}
              activeOpacity={0.8}
            >
              <Text style={styles.primaryBtnText}>Send Message</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
  },
  modal: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 60,
    backgroundColor: 'rgba(15, 23, 42, 0.98)',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -20 },
    shadowOpacity: 0.4,
    shadowRadius: 40,
    elevation: 20,
  },
  heartContainer: {
    position: 'absolute',
    top: -40,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  heartEmoji: {
    fontSize: 72,
    textShadowColor: 'rgba(244, 63, 94, 0.6)',
    textShadowOffset: { width: 0, height: 4 },
    textShadowRadius: 12,
  },
  modalContent: {
    alignItems: 'center',
    gap: 16,
  },
  profileImage: {
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 3,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  } as const,
  infoContainer: {
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  matchText: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#ffffff',
    fontFamily: 'Outfit-SemiBold',
  },
  nameText: {
    fontSize: 22,
    fontWeight: '600',
    color: '#f8fafc',
    marginTop: 8,
  },
  compatibilityBadge: {
    backgroundColor: '#f43f5e',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 24,
    marginTop: 4,
  },
  compatibilityText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#ffffff',
  },
  professionText: {
    fontSize: 14,
    color: '#94a3b8',
    marginTop: 4,
  },
  subText: {
    fontSize: 14,
    color: '#64748b',
    textAlign: 'center',
    marginTop: 8,
    paddingHorizontal: 24,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 24,
    width: '100%',
  },
  secondaryBtn: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  secondaryBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#94a3b8',
  },
  primaryBtn: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: '#f43f5e',
    shadowColor: '#f43f5e',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 8,
  },
  primaryBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#ffffff',
  },
});
