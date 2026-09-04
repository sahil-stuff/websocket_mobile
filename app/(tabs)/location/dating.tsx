import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, Animated, Easing, Switch, Alert, TouchableOpacity,
  FlatList, ActivityIndicator, Modal, TextInput, ScrollView
} from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { datingApi } from '../../../src/services/datingApi';
import { socketClient } from '../../../src/core/socket/socketClient';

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
  location?: { coordinates: [number, number] };
}

export default function DatingSubServiceScreen() {
  const router = useRouter();
  const [incognito, setIncognito] = useState(false);
  const [profiles, setProfiles] = useState<DatingProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showProfileModal, setShowProfileModal] = useState(false);

  // Profile Form State
  const [profileForm, setProfileForm] = useState({
    displayName: '',
    age: '25',
    gender: 'other',
    bio: '',
    profession: '',
    interests: 'Music, Travel, Tech',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const rotation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: 4000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    ).start();

    loadDiscoveryFeed();
    loadOwnProfile();

    const handleMatch = (data: any) => {
      Alert.alert("It's a Match! 🎉", "You have a new connection!");
    };
    socketClient.getSocket()?.on('dating:match', handleMatch);

    return () => {
      socketClient.getSocket()?.off('dating:match', handleMatch);
    };
  }, []);

  const loadOwnProfile = async () => {
    try {
      const res = await datingApi.getProfile();
      const p = res.data || res;
      if (p && p.displayName) {
        setProfileForm({
          displayName: p.displayName || '',
          age: (p.age || 25).toString(),
          gender: p.gender || 'other',
          bio: p.bio || '',
          profession: p.profession || '',
          interests: Array.isArray(p.interests) ? p.interests.join(', ') : 'Music, Travel, Tech',
        });
      }
    } catch (err) {}
  };

  const loadDiscoveryFeed = async () => {
    try {
      setLoading(true);
      const res = await datingApi.getDiscoveryFeed();
      const data = res.data?.profiles || res.data || [];
      if (Array.isArray(data)) setProfiles(data);
    } catch (error: any) {
      if (error?.response?.status === 404 && error?.response?.data?.code === 'DATING_PROFILE_NOT_FOUND') {
        setShowProfileModal(true);
      }
      setProfiles([]);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!profileForm.displayName.trim()) {
      Alert.alert('Validation Error', 'Please enter your Display Name.');
      return;
    }
    setSavingProfile(true);
    try {
      const payload = {
        displayName: profileForm.displayName.trim(),
        age: parseInt(profileForm.age) || 25,
        gender: profileForm.gender,
        bio: profileForm.bio.trim(),
        profession: profileForm.profession.trim(),
        interests: profileForm.interests.split(',').map(s => s.trim()).filter(Boolean),
      };

      try {
        await datingApi.updateProfile(payload);
      } catch (err) {
        await datingApi.createProfile(payload);
      }

      Alert.alert('Success 🎉', 'Your Dating Profile is updated!');
      setShowProfileModal(false);
      loadDiscoveryFeed();
    } catch (err: any) {
      console.error(err);
      Alert.alert('Error', err?.response?.data?.message || 'Failed to save profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleIncognitoChange = async (val: boolean) => {
    setIncognito(val);
    try {
      await datingApi.updatePrivacy({ incognitoMode: val });
    } catch (error) {
      console.error('Failed to update privacy:', error);
      Alert.alert('Error', 'Failed to update privacy mode');
      setIncognito(!val);
    }
  };

  const handleLike = async (profileId: string) => {
    try {
      const res = await datingApi.swipe(profileId, 'like');
      if (res.matched) Alert.alert("It's a Match! 🎉", "You have a new connection!");
      setProfiles(prev => prev.filter(p => p._id !== profileId));
    } catch (error) {
      console.error('Failed to like:', error);
      Alert.alert('Error', 'Failed to like profile');
    }
  };

  const handlePass = async (profileId: string) => {
    try {
      await datingApi.swipe(profileId, 'pass');
      setProfiles(prev => prev.filter(p => p._id !== profileId));
    } catch (error) {
      console.error('Failed to pass:', error);
    }
  };

  const handleSuperLike = async (profileId: string) => {
    try {
      const res = await datingApi.swipe(profileId, 'superlike');
      if (res.matched) Alert.alert("It's a Match! 🎉", "Super Like matched!");
      setProfiles(prev => prev.filter(p => p._id !== profileId));
    } catch (error) {
      console.error('Failed to super like:', error);
    }
  };

  const rotate = rotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const currentProfile = profiles[currentIndex];

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <MaterialIcons name="arrow-back" size={20} color="#cbd5e1" />
          </TouchableOpacity>
          <View>
            <Text style={styles.headerTitle}>💕 Dating Discovery</Text>
            <Text style={styles.headerSubtitle}>{profiles.length} profiles nearby</Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => setShowProfileModal(true)} style={styles.editProfileBtn}>
            <MaterialIcons name="person" size={20} color="#ec4899" />
          </TouchableOpacity>
          <View style={styles.incognitoContainer}>
            <Text style={styles.incognitoText}>Incognito</Text>
            <Switch value={incognito} onValueChange={handleIncognitoChange} trackColor={{ false: '#334155', true: '#ec4899' }} />
          </View>
        </View>
      </View>

      {/* Main Content */}
      {loading ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color="#ec4899" />
          <Text style={{ color: '#94a3b8', textAlign: 'center', marginTop: 16 }}>Scanning for nearby singles...</Text>
        </View>
      ) : profiles.length === 0 ? (
        <View style={styles.emptyState}>
          <MaterialIcons name="favorite-border" size={60} color="#ec4899" />
          <Text style={styles.emptyTitle}>No dating profiles found</Text>
          <Text style={styles.emptySubtitle}>Set up your profile to start discovering nearby matches!</Text>
          <View style={{ gap: 12, width: '100%', marginTop: 8 }}>
            <TouchableOpacity style={styles.createProfileMainBtn} onPress={() => setShowProfileModal(true)}>
              <Text style={styles.createProfileMainBtnText}>✨ Set Up My Dating Profile</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.refreshBtn} onPress={loadDiscoveryFeed}>
              <Text style={styles.refreshBtnText}>Refresh Feed</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={styles.radarContainer}>
          <View style={[styles.circle, styles.circle1]} />
          <View style={[styles.circle, styles.circle2]} />
          <View style={[styles.circle, styles.circle3]} />
          <Animated.View style={[styles.sweep, { transform: [{ rotate }] }]}>
            <View style={styles.sweepLine} />
          </Animated.View>

          {currentProfile && (
            <View style={styles.profileCard}>
              <View style={styles.profileImageContainer}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{currentProfile.displayName.charAt(0)}</Text>
                </View>
                <View style={styles.badgeContainer}>
                  {currentProfile.compatibilityScore && (
                    <View style={styles.matchBadge}>
                      <Text style={styles.matchBadgeText}>{Math.round(currentProfile.compatibilityScore * 100)}% Match</Text>
                    </View>
                  )}
                </View>
              </View>

              <View style={styles.profileInfo}>
                <View style={styles.profileNameRow}>
                  <Text style={styles.profileName}>{currentProfile.displayName}, {currentProfile.age}</Text>
                </View>
                {currentProfile.profession && <Text style={styles.profileProfession}>{currentProfile.profession}</Text>}
                {currentProfile.bio && <Text style={styles.profileBio} numberOfLines={3}>{currentProfile.bio}</Text>}
                {currentProfile.interests && currentProfile.interests.length > 0 && (
                  <View style={styles.interestsRow}>
                    {currentProfile.interests.slice(0, 4).map((interest, i) => (
                      <View key={i} style={styles.interestPill}>
                        <Text style={styles.interestText}>{interest}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>

              <View style={styles.actionButtons}>
                <TouchableOpacity style={[styles.actionBtn, styles.passBtn]} onPress={() => handlePass(currentProfile._id)}>
                  <MaterialIcons name="close" size={24} color="#ffffff" />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.actionBtn, styles.superLikeBtn]} onPress={() => handleSuperLike(currentProfile._id)}>
                  <MaterialIcons name="star" size={24} color="#fbbf24" />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.actionBtn, styles.likeBtn]} onPress={() => handleLike(currentProfile._id)}>
                  <MaterialIcons name="favorite" size={24} color="#ffffff" />
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      )}

      {/* Dating Profile Setup Modal */}
      <Modal visible={showProfileModal} animationType="slide" transparent onRequestClose={() => setShowProfileModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>💕 My Dating Profile</Text>
              <TouchableOpacity onPress={() => setShowProfileModal(false)}>
                <MaterialIcons name="close" size={24} color="#94a3b8" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.fieldLabel}>Display Name *</Text>
              <TextInput
                value={profileForm.displayName}
                onChangeText={v => setProfileForm({ ...profileForm, displayName: v })}
                placeholder="e.g. Alex"
                placeholderTextColor="#475569"
                style={styles.input}
              />

              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Age *</Text>
                  <TextInput
                    value={profileForm.age}
                    onChangeText={v => setProfileForm({ ...profileForm, age: v })}
                    placeholder="25"
                    keyboardType="number-pad"
                    placeholderTextColor="#475569"
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Gender</Text>
                  <TextInput
                    value={profileForm.gender}
                    onChangeText={v => setProfileForm({ ...profileForm, gender: v })}
                    placeholder="male/female/other"
                    placeholderTextColor="#475569"
                    style={styles.input}
                  />
                </View>
              </View>

              <Text style={styles.fieldLabel}>Profession</Text>
              <TextInput
                value={profileForm.profession}
                onChangeText={v => setProfileForm({ ...profileForm, profession: v })}
                placeholder="e.g. Software Engineer"
                placeholderTextColor="#475569"
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Bio</Text>
              <TextInput
                value={profileForm.bio}
                onChangeText={v => setProfileForm({ ...profileForm, bio: v })}
                placeholder="Tell potential matches about yourself..."
                placeholderTextColor="#475569"
                style={[styles.input, { height: 80, textAlignVertical: 'top' }]}
                multiline
              />

              <Text style={styles.fieldLabel}>Interests (comma separated)</Text>
              <TextInput
                value={profileForm.interests}
                onChangeText={v => setProfileForm({ ...profileForm, interests: v })}
                placeholder="e.g. Music, Travel, Fitness, Movies"
                placeholderTextColor="#475569"
                style={styles.input}
              />

              <TouchableOpacity style={styles.saveProfileBtn} onPress={handleSaveProfile} disabled={savingProfile}>
                {savingProfile ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveProfileBtnText}>Save Profile & Discover Matches</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#090d16' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    paddingTop: 48,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  headerSubtitle: { color: '#ec4899', fontSize: 12, marginTop: 2, fontWeight: '600' },
  incognitoContainer: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  incognitoText: { color: '#94a3b8', fontSize: 12, fontWeight: '600' },
  editProfileBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(236, 72, 153, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(236, 72, 153, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },

  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 12 },
  emptyTitle: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  emptySubtitle: { color: '#94a3b8', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  createProfileMainBtn: {
    backgroundColor: '#ec4899',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  createProfileMainBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
  refreshBtn: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  refreshBtnText: { color: '#cbd5e1', fontWeight: '600', fontSize: 14 },

  radarContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', position: 'relative' },
  circle: {
    position: 'absolute',
    borderRadius: 1000,
    borderWidth: 1,
    borderColor: 'rgba(236,72,153,0.15)',
  },
  circle1: { width: 140, height: 140 },
  circle2: { width: 240, height: 240 },
  circle3: { width: 340, height: 340 },
  sweep: { position: 'absolute', width: 340, height: 340, justifyContent: 'center', alignItems: 'center' },
  sweepLine: { width: 170, height: 2, backgroundColor: '#ec4899', position: 'absolute', right: 170 },

  profileCard: {
    width: '88%',
    backgroundColor: '#0f172a',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(236,72,153,0.3)',
    overflow: 'hidden',
    shadowColor: '#ec4899',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 10,
  },
  profileImageContainer: { height: 160, backgroundColor: 'rgba(236,72,153,0.1)', justifyContent: 'center', alignItems: 'center' },
  avatar: { width: 80, height: 80, borderRadius: 40, backgroundColor: '#ec4899', justifyContent: 'center', alignItems: 'center' },
  avatarText: { color: '#fff', fontSize: 36, fontWeight: 'bold' },
  badgeContainer: { position: 'absolute', top: 12, right: 12 },
  matchBadge: { backgroundColor: '#22c55e', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  matchBadgeText: { color: '#fff', fontSize: 11, fontWeight: 'bold' },

  profileInfo: { padding: 16, gap: 6 },
  profileNameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  profileName: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  profileProfession: { color: '#ec4899', fontSize: 13, fontWeight: '600' },
  profileBio: { color: '#94a3b8', fontSize: 13, lineHeight: 18 },
  interestsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  interestPill: { backgroundColor: 'rgba(255,255,255,0.06)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  interestText: { color: '#cbd5e1', fontSize: 11 },

  actionButtons: { flexDirection: 'row', justifyContent: 'center', gap: 20, padding: 16 },
  actionBtn: { width: 52, height: 52, borderRadius: 26, justifyContent: 'center', alignItems: 'center' },
  passBtn: { backgroundColor: '#1e293b', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  superLikeBtn: { backgroundColor: '#f59e0b' },
  likeBtn: { backgroundColor: '#ec4899' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: '#0f172a',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(236,72,153,0.3)',
    padding: 20,
    maxHeight: '90%',
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#fff' },
  fieldLabel: { fontSize: 13, color: '#94a3b8', fontWeight: '600', marginBottom: 8 },
  input: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#fff',
    fontSize: 14,
    marginBottom: 16,
  },
  saveProfileBtn: {
    backgroundColor: '#ec4899',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 24,
  },
  saveProfileBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
});
