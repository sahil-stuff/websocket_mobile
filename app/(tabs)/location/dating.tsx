import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ImageBackground, StyleSheet, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { theme } from '../../../src/theme/tokens';

export default function DatingDeckScreen() {
  const router = useRouter();

  const [currentIndex, setCurrentIndex] = useState(0);

  const profiles = [
    {
      id: 'd_1',
      name: 'Sophia',
      age: 23,
      distance: '2.4 km away',
      bio: 'Coffee lover, full-stack dev & UI designer. Looking for tech conversations & coffee dates! ☕',
      photo: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=600&q=80',
    },
    {
      id: 'd_2',
      name: 'Elena',
      age: 25,
      distance: '4.1 km away',
      bio: 'Mobile architect & hiker. Let us talk WebRTC & AI agents! 🏔️',
      photo: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80',
    },
  ];

  const currentProfile = profiles[currentIndex % profiles.length];

  return (
    <View style={styles.container}>
      {/* Dating Glass Header Bar */}
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <Text style={styles.datingIcon}>❤️</Text>
          <Text style={styles.headerTitle}>Dating Deck</Text>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity onPress={() => Alert.alert("Coming Soon")} style={styles.iconBtn}>
            <Text style={styles.iconText}>⚙️</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push('/dating/create' as any)} style={styles.registerBtn}>
            <Text style={styles.registerBtnText}>Profile</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Swipe Profile Card */}
      <View style={styles.cardContainer}>
        <ImageBackground
          source={{ uri: currentProfile.photo }}
          style={styles.profileCard}
          imageStyle={styles.profileCardImage}
        >
          {/* Top Distance Pill */}
          <View style={styles.distancePill}>
            <Text style={styles.distanceText}>📍 {currentProfile.distance}</Text>
          </View>

          {/* Bottom Profile Information Overlay */}
          <View style={styles.infoOverlay}>
            <Text style={styles.nameText}>{currentProfile.name}, {currentProfile.age}</Text>
            <Text style={styles.bioText}>{currentProfile.bio}</Text>

            {/* Quick Action Pills */}
            <View style={styles.tagRow}>
              <View style={styles.tag}>
                <Text style={styles.tagText}>☕ Coffee & Tech</Text>
              </View>
              <View style={styles.tag}>
                <Text style={styles.tagText}>💻 Full-Stack</Text>
              </View>
            </View>
          </View>
        </ImageBackground>
      </View>

      {/* Pass & Like Control Buttons Row */}
      <View style={styles.controlsRow}>
        <TouchableOpacity
          onPress={() => setCurrentIndex((prev) => prev + 1)}
          style={[styles.swipeBtn, styles.passBtn]}
        >
          <Text style={styles.passIcon}>✕</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => Alert.alert("Coming Soon")}
          style={[styles.swipeBtn, styles.likeBtn]}
        >
          <Text style={styles.likeIcon}>❤️</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.bg.base,
    justifyContent: 'space-between',
    paddingTop: 54,
    paddingBottom: 24,
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  datingIcon: {
    fontSize: 20,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#ffffff',
    fontFamily: theme.typography.fontFamily.display,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    alignItems: 'center',
    justify: 'center',
  },
  iconText: {
    fontSize: 14,
  },
  registerBtn: {
    backgroundColor: 'rgba(244, 63, 94, 0.2)',
    borderColor: 'rgba(244, 63, 94, 0.4)',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  registerBtnText: {
    fontSize: 11,
    color: '#fb7185',
    fontWeight: 'bold',
  },
  cardContainer: {
    flex: 1,
    my: 16,
  },
  profileCard: {
    width: '100%',
    height: '100%',
    borderRadius: 32,
    justifyContent: 'space-between',
    padding: 20,
    overflow: 'hidden',
  },
  profileCardImage: {
    borderRadius: 32,
  },
  distancePill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(2, 6, 23, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  distanceText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: 'bold',
  },
  infoOverlay: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 24,
    padding: 16,
    gap: 8,
  },
  nameText: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#ffffff',
    fontFamily: theme.typography.fontFamily.display,
  },
  bioText: {
    fontSize: 12,
    color: '#cbd5e1',
    lineHeight: 18,
  },
  tagRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  tag: {
    backgroundColor: 'rgba(244, 63, 94, 0.2)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  tagText: {
    fontSize: 10,
    color: '#fb7185',
    fontWeight: 'bold',
  },
  controlsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 28,
  },
  swipeBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  passBtn: {
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    borderWidth: 2,
    borderColor: '#64748b',
  },
  passIcon: {
    color: '#94a3b8',
    fontSize: 24,
    fontWeight: 'bold',
  },
  likeBtn: {
    backgroundColor: theme.colors.accent.dating,
    shadowColor: theme.colors.accent.dating,
  },
  likeIcon: {
    fontSize: 28,
  },
});
