import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity,
  StyleSheet, Platform, StatusBar, Dimensions, ActivityIndicator
} from 'react-native';
import { Image, ImageBackground } from 'expo-image';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';

import { useTheme } from '../../../src/hooks/useTheme';

const { width, height } = Dimensions.get('window');

const GLASS = {
  backgroundColor: 'rgba(15, 23, 42, 0.4)',
  borderWidth: 1,
  borderColor: 'rgba(255, 255, 255, 0.1)',
};

export default function DatingDiscoverScreen() {
  const router = useRouter();
  const { isDark, colors } = useTheme();
  const [profiles, setProfiles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axiosClient.get(ENDPOINTS.DATING.DISCOVERY)
      .then((res) => {
        setProfiles(res.data.data || res.data || []);
      })
      .catch((err) => {
        console.error('Error fetching dating profiles', err);
        setProfiles([]);
      })
      .finally(() => setLoading(false));
  }, []);

  const topProfile = profiles.length > 0 ? profiles[0] : null;

  const handleSwipe = async (action: 'like' | 'pass', isSuperLike = false) => {
    if (!topProfile) return;
    
    const targetId = topProfile._id;
    const profileToRevert = topProfile;
    // Optimistic UI update
    setProfiles(prev => prev.slice(1));
    
    try {
      if (action === 'like') {
        await axiosClient.post(`${ENDPOINTS.DATING.SWIPE}/like/${targetId}`, { isSuperLike });
      } else {
        await axiosClient.post(`${ENDPOINTS.DATING.SWIPE}/pass/${targetId}`);
      }
    } catch (error) {
      console.error('Failed to swipe', error);
      // Revert optimism
      setProfiles(prev => [profileToRevert, ...prev]);
    }
  };

  return (
    <View style={[s.root, { backgroundColor: colors.bg }]}>
      <StatusBar barStyle={colors.statusBar} translucent backgroundColor="transparent" />

      {/* Header */}
      <View style={[s.header, { backgroundColor: colors.headerBg }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => router.back()} style={[s.iconBtn, { backgroundColor: colors.iconBg }]}>
            <MaterialIcons name="arrow-back" size={20} color={colors.iconColor} />
          </TouchableOpacity>
          <Text style={[s.headerTitle, { color: colors.textPrimary }]}>Discover</Text>
        </View>
        <TouchableOpacity style={[s.iconBtn, { backgroundColor: colors.iconBg }]} onPress={() => router.push('/(tabs)/dating/matches' as any)}>
          <MaterialIcons name="forum" size={20} color="#ec4899" />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color="#ec4899" />
        </View>
      ) : topProfile ? (
        <View style={s.cardContainer}>
          {/* Main Swipe Card */}
          <View style={s.card}>
            <ImageBackground 
              source={{ uri: topProfile.avatar || topProfile.photos?.[0] || 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&q=80&w=800' }}
              style={s.cardImage}
              imageStyle={{ borderRadius: 24 }}
            >
              <View style={s.gradientOverlay} />
              
              <View style={s.cardInfo}>
                <View style={s.badgeRow}>
                  <View style={s.onlineDot} />
                  <Text style={s.onlineText}>RECENTLY ACTIVE</Text>
                </View>
                
                <View style={s.nameRow}>
                  <Text style={s.nameText}>{topProfile.username || topProfile.name || 'User'}, {topProfile.age || 24}</Text>
                  <MaterialIcons name="verified" size={20} color="#38bdf8" />
                </View>
                
                <View style={s.metaRow}>
                  <MaterialIcons name="work" size={14} color="#e2e8f0" />
                  <Text style={s.metaText}>{topProfile.occupation || 'Professional'}</Text>
                </View>
                
                <View style={s.metaRow}>
                  <MaterialIcons name="location-on" size={14} color="#e2e8f0" />
                  <Text style={s.metaText}>{topProfile.distance ? `${topProfile.distance} miles away` : '2 miles away'}</Text>
                </View>
              </View>
            </ImageBackground>
          </View>

          {/* Action Buttons */}
          <View style={s.actionRow}>
            <TouchableOpacity style={s.actionBtnSmall} onPress={() => {}}>
              <MaterialIcons name="undo" size={24} color="#eab308" />
            </TouchableOpacity>
            
            <TouchableOpacity style={s.actionBtnLarge} onPress={() => handleSwipe('pass')}>
              <MaterialIcons name="close" size={32} color="#ef4444" />
            </TouchableOpacity>
            
            <TouchableOpacity style={s.actionBtnLarge} onPress={() => handleSwipe('like')}>
              <MaterialIcons name="favorite" size={32} color="#3b82f6" />
            </TouchableOpacity>
            
            <TouchableOpacity style={s.actionBtnSmall} onPress={() => handleSwipe('like', true)}>
              <MaterialIcons name="star" size={24} color="#a855f7" />
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <Text style={{ color: '#fff' }}>No profiles found nearby.</Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },
  bgGlowPink: {
    position: 'absolute', top: 0, left: 0,
    width: 250, height: 250, borderRadius: 125,
    backgroundColor: 'rgba(236,72,153,0.15)',
  },
  bgGlowPurple: {
    position: 'absolute', bottom: 0, right: 0,
    width: 250, height: 250, borderRadius: 125,
    backgroundColor: 'rgba(147,51,234,0.15)',
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingBottom: 14,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 12 : 12,
  },
  iconBtn: {
    width: 40, height: 40, borderRadius: 20, ...GLASS,
    alignItems: 'center', justifyContent: 'center'
  },
  titleBox: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#ffffff', letterSpacing: -0.5 },
  filterDot: {
    position: 'absolute', top: 8, right: 8,
    width: 8, height: 8, borderRadius: 4,
    backgroundColor: '#ec4899', borderWidth: 1, borderColor: '#090d16'
  },
  content: { flex: 1, padding: 16, paddingBottom: 40 },
  swipeCard: {
    flex: 1, borderRadius: 32, overflow: 'hidden',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    justifyContent: 'space-between'
  },
  badgeRow: { padding: 20 },
  activeBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    ...GLASS, alignSelf: 'flex-start',
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16,
  },
  activeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#34d399' },
  activeText: { color: '#ffffff', fontSize: 11, fontWeight: 'bold' },
  cardBottom: {
    padding: 24, paddingBottom: 100,
    backgroundColor: 'rgba(0,0,0,0.5)'
  },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  profileName: { fontSize: 32, fontWeight: 'bold', color: '#ffffff' },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  locationText: { color: '#e2e8f0', fontSize: 13, fontWeight: '600' },
  infoBtn: {
    width: 40, height: 40, borderRadius: 20, ...GLASS,
    alignItems: 'center', justifyContent: 'center'
  },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  tag: {
    ...GLASS, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 0
  },
  tagText: { color: '#ffffff', fontSize: 11, fontWeight: '600' },
  actionRow: {
    position: 'absolute', bottom: 60, left: 0, right: 0,
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 24
  },
  actionBtnSmall: {
    width: 60, height: 60, borderRadius: 30,
    backgroundColor: 'rgba(30,41,59,0.9)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.5, shadowRadius: 16, elevation: 10
  },
  actionBtnLarge: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: '#ec4899',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#ec4899', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.6, shadowRadius: 16, elevation: 12
  },
  cardContainer: {
    flex: 1, paddingHorizontal: 16, paddingBottom: 100,
  },
  card: {
    flex: 1, borderRadius: 24, overflow: 'hidden',
  },
  cardImage: {
    flex: 1, justifyContent: 'flex-end',
  },
  gradientOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  cardInfo: {
    padding: 20, gap: 6, zIndex: 10,
  },
  onlineDot: {
    width: 8, height: 8, borderRadius: 4, backgroundColor: '#34d399',
  },
  onlineText: {
    color: '#34d399', fontSize: 10, fontWeight: 'bold', letterSpacing: 1,
  },
  nameText: {
    color: '#ffffff', fontSize: 28, fontWeight: 'bold',
  },
  metaRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  metaText: {
    color: '#cbd5e1', fontSize: 14,
  }
});
