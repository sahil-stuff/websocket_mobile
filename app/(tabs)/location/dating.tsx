import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, Image, TextInput, Modal,
  ActivityIndicator, StyleSheet, ScrollView, Switch,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { datingApi } from '../../../src/services/datingApi';
import { socketClient } from '../../../src/core/socket/socketClient';
import { useToast } from '../../../src/context/ToastContext';
import { ASTRA_MAP } from '../../../src/theme/astraMapTokens';

export function formatCompatibility(raw: any): string | null {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  const pct = n <= 1 ? Math.round(n * 100) : Math.min(100, Math.round(n));
  return `${pct}% Match`;
}

export default function LocationDatingScreen() {
  const { showSuccess, showError, showInfo } = useToast();

  const [profiles, setProfiles] = useState<any[]>([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [needsProfile, setNeedsProfile] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);

  const [bio, setBio] = useState('');
  const [age, setAge] = useState('25');
  const [gender, setGender] = useState<'male' | 'female' | 'other'>('other');
  const [interests, setInterests] = useState('Music, Travel, Coffee');
  const [incognitoMode, setIncognitoMode] = useState(false);
  const [saving, setSaving] = useState(false);

  const hydrateMyProfile = useCallback(async () => {
    try {
      const res = await datingApi.getProfile();
      const prof = res?.data || res?.profile || res;
      if (prof && typeof prof === 'object' && (prof._id || prof.age || prof.bio)) {
        if (typeof prof.bio === 'string') setBio(prof.bio);
        if (typeof prof.age === 'number') setAge(String(prof.age));
        const g = String(prof.gender || '').toLowerCase();
        if (g === 'male' || g === 'female' || g === 'other') setGender(g);
        if (Array.isArray(prof.interests) && prof.interests.length > 0) {
          setInterests(prof.interests.join(', '));
        }
        setIncognitoMode(Boolean(prof.incognitoMode ?? prof.privacy?.incognitoMode));
      }
    } catch {
      // 404 is expected when the user hasn't created a dating profile yet
    }
  }, []);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      const res = await datingApi.getDiscoveryFeed();
      const list = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : Array.isArray(res?.profiles) ? res.profiles : [];
      setProfiles(list);
      setIndex(0);
      setNeedsProfile(false);
    } catch (err: any) {
      const status = err?.response?.status;
      const code = err?.response?.data?.code;
      if (status === 404 || code === 'DATING_PROFILE_NOT_FOUND') {
        setNeedsProfile(true);
      } else {
        showError(err?.response?.data?.message || 'Unable to load dating radar');
      }
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    hydrateMyProfile();
    loadFeed();
  }, [hydrateMyProfile, loadFeed]);

  // Listen for real-time dating matches across socket reconnects
  useEffect(() => {
    const handleRealtimeMatch = (payload: any) => {
      const matchName =
        payload?.displayName ||
        payload?.otherProfile?.displayName ||
        payload?.datingProfiles?.[0]?.displayName ||
        'someone nearby';
      showSuccess(`It's a match with ${matchName}!`);
    };

    return socketClient.onSocketChange((sock) => {
      if (!sock) return;
      sock.on('dating:match', handleRealtimeMatch);
      sock.on('dating:match-found', handleRealtimeMatch);
      return () => {
        sock.off('dating:match', handleRealtimeMatch);
        sock.off('dating:match-found', handleRealtimeMatch);
      };
    });
  }, [showSuccess]);

  const handleToggleIncognito = async (next: boolean) => {
    const prev = incognitoMode;
    setIncognitoMode(next);
    try {
      await datingApi.updatePrivacy({ incognitoMode: next });
      showInfo(next ? 'Incognito enabled — hidden from discovery' : 'Incognito off — visible on Dating Radar');
    } catch (err: any) {
      setIncognitoMode(prev);
      showError(err?.response?.data?.message || 'Could not update incognito mode');
    }
  };

  const handleSaveProfile = async () => {
    const parsedAge = Number(age);
    if (!Number.isFinite(parsedAge) || parsedAge < 18 || parsedAge > 100) {
      showError('Enter a valid age (18-100)');
      return;
    }
    setSaving(true);
    const payload = {
      bio: bio.trim() || 'Exploring nearby connections',
      age: parsedAge,
      gender,
      interests: interests.split(',').map((s) => s.trim()).filter(Boolean),
    };
    try {
      try {
        await datingApi.createProfile(payload);
      } catch {
        await datingApi.updateProfile(payload);
      }
      showSuccess('Dating profile saved');
      setShowProfileModal(false);
      setNeedsProfile(false);
      hydrateMyProfile();
      loadFeed();
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Could not save dating profile');
    } finally {
      setSaving(false);
    }
  };

  const handleSwipe = async (action: 'like' | 'pass' | 'superlike') => {
    const current = profiles[index];
    if (!current) return;
    const id = String(current._id || current.id);
    setIndex((i) => i + 1);
    try {
      const res = await datingApi.swipe(id, action);
      if (res?.matched || res?.data?.matched) {
        showSuccess(`It's a match with ${current.displayName || current.name || 'this user'}!`);
      } else if (action === 'superlike') {
        showInfo('Superlike sent');
      }
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Swipe failed');
    }
  };

  const current = profiles[index];
  const photoUrl = current?.photos?.[0]?.url || (typeof current?.photos?.[0] === 'string' ? current.photos[0] : null) || current?.avatar;
  const matchBadge = formatCompatibility(current?.compatibilityScore);

  return (
    <View style={s.root}>
      <View style={s.header}>
        <View>
          <Text style={s.h1}>Dating Radar</Text>
          <Text style={s.sub}>{incognitoMode ? 'Incognito active (hidden)' : 'Opt-in nearby profiles'}</Text>
        </View>
        <TouchableOpacity style={s.profileBtn} onPress={() => setShowProfileModal(true)}>
          <MaterialIcons name="tune" size={16} color={ASTRA_MAP.datingText} />
          <Text style={s.profileBtnText}>My Profile</Text>
        </TouchableOpacity>
      </View>

      {!needsProfile && (
        <View style={s.incognitoBar}>
          <MaterialIcons
            name={incognitoMode ? 'visibility-off' : 'visibility'}
            size={18}
            color={incognitoMode ? ASTRA_MAP.datingText : ASTRA_MAP.textSecondary}
          />
          <View style={{ flex: 1 }}>
            <Text style={s.incognitoTitle}>Incognito Mode</Text>
            <Text style={s.incognitoSub}>
              {incognitoMode ? 'Only people you like can see your profile' : 'Visible to nearby dating members'}
            </Text>
          </View>
          <Switch
            value={incognitoMode}
            onValueChange={handleToggleIncognito}
            trackColor={{ false: ASTRA_MAP.borderStrong, true: ASTRA_MAP.dating }}
            thumbColor="#fff"
          />
        </View>
      )}

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator color={ASTRA_MAP.dating} />
          <Text style={s.muted}>Scanning nearby profiles...</Text>
        </View>
      ) : needsProfile ? (
        <View style={s.center}>
          <View style={s.iconHalo}>
            <MaterialIcons name="favorite" size={32} color={ASTRA_MAP.datingText} />
          </View>
          <Text style={s.emptyTitle}>Create your Dating Profile</Text>
          <Text style={s.muted}>Set up your opt-in dating card to discover and match with people nearby.</Text>
          <TouchableOpacity style={s.primaryBtn} onPress={() => setShowProfileModal(true)}>
            <Text style={s.primaryBtnText}>Set Up Profile</Text>
          </TouchableOpacity>
        </View>
      ) : !current ? (
        <View style={s.center}>
          <MaterialIcons name="explore" size={38} color={ASTRA_MAP.textMuted} />
          <Text style={s.emptyTitle}>You're all caught up</Text>
          <Text style={s.muted}>No more nearby dating profiles right now.</Text>
          <TouchableOpacity style={s.secondaryBtn} onPress={loadFeed}>
            <Text style={s.secondaryBtnText}>Refresh Radar</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView contentContainerStyle={s.cardWrap}>
          <View style={s.profileCard}>
            <View style={s.photoArea}>
              {photoUrl ? (
                <Image source={{ uri: photoUrl }} style={s.photo} resizeMode="cover" />
              ) : (
                <View style={s.initialsBox}>
                  <Text style={s.initialsText}>
                    {(current.displayName || current.name || 'U').slice(0, 2).toUpperCase()}
                  </Text>
                </View>
              )}
              {matchBadge && (
                <View style={s.matchPill}>
                  <Text style={s.matchPillText}>{matchBadge}</Text>
                </View>
              )}
            </View>

            <View style={s.cardBody}>
              <Text style={s.name}>
                {current.displayName || current.name || 'Nearby Member'}
                {current.age ? `, ${current.age}` : ''}
              </Text>
              {!!current.bio && <Text style={s.bio}>{current.bio}</Text>}
              {Array.isArray(current.interests) && current.interests.length > 0 && (
                <View style={s.tagsRow}>
                  {current.interests.slice(0, 6).map((tag: string, i: number) => (
                    <View key={i} style={s.tagPill}>
                      <Text style={s.tagText}>{tag}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </View>

          <View style={s.swipeBar}>
            <TouchableOpacity style={[s.swipeBtn, s.passBtn]} onPress={() => handleSwipe('pass')} accessibilityLabel="Pass">
              <MaterialIcons name="close" size={26} color={ASTRA_MAP.danger} />
            </TouchableOpacity>
            <TouchableOpacity style={[s.swipeBtn, s.superBtn]} onPress={() => handleSwipe('superlike')} accessibilityLabel="Superlike">
              <MaterialIcons name="star" size={24} color={ASTRA_MAP.event} />
            </TouchableOpacity>
            <TouchableOpacity style={[s.swipeBtn, s.likeBtn]} onPress={() => handleSwipe('like')} accessibilityLabel="Like">
              <MaterialIcons name="favorite" size={26} color={ASTRA_MAP.match} />
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}

      <Modal visible={showProfileModal} transparent animationType="slide" onRequestClose={() => setShowProfileModal(false)}>
        <View style={s.modalBackdrop}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>My Dating Profile</Text>
            <Text style={s.fieldLabel}>Age *</Text>
            <TextInput
              style={s.input}
              keyboardType="number-pad"
              value={age}
              onChangeText={setAge}
              placeholder="25"
              placeholderTextColor={ASTRA_MAP.textMuted}
            />
            <Text style={s.fieldLabel}>Gender</Text>
            <View style={s.genderRow}>
              {(['male', 'female', 'other'] as const).map((g) => (
                <TouchableOpacity
                  key={g}
                  onPress={() => setGender(g)}
                  style={[s.genderPill, gender === g && s.genderPillActive]}
                >
                  <Text style={[s.genderText, gender === g && s.genderTextActive]}>
                    {g.charAt(0).toUpperCase() + g.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={s.fieldLabel}>Bio</Text>
            <TextInput
              style={[s.input, { height: 70, textAlignVertical: 'top' }]}
              multiline
              value={bio}
              onChangeText={setBio}
              placeholder="Write a short bio..."
              placeholderTextColor={ASTRA_MAP.textMuted}
            />
            <Text style={s.fieldLabel}>Interests (comma separated)</Text>
            <TextInput
              style={s.input}
              value={interests}
              onChangeText={setInterests}
              placeholder="Music, Coffee, Travel"
              placeholderTextColor={ASTRA_MAP.textMuted}
            />
            <View style={s.modalActions}>
              <TouchableOpacity style={[s.secondaryBtn, { flex: 1 }]} onPress={() => setShowProfileModal(false)}>
                <Text style={s.secondaryBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.primaryBtn, { flex: 1 }]} disabled={saving} onPress={handleSaveProfile}>
                <Text style={s.primaryBtnText}>{saving ? 'Saving...' : 'Save Profile'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: ASTRA_MAP.canvas },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  h1: { color: ASTRA_MAP.textPrimary, fontSize: 20, fontWeight: '700' },
  sub: { color: ASTRA_MAP.textMuted, fontSize: 12, marginTop: 2 },
  profileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.datingBg,
    borderWidth: 1,
    borderColor: ASTRA_MAP.dating,
  },
  profileBtnText: { color: ASTRA_MAP.datingText, fontWeight: '700', fontSize: 12.5 },
  incognitoBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.surfaceSolid,
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
  },
  incognitoTitle: { color: ASTRA_MAP.textPrimary, fontSize: 13, fontWeight: '600' },
  incognitoSub: { color: ASTRA_MAP.textMuted, fontSize: 11 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  iconHalo: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: ASTRA_MAP.datingBg,
    borderWidth: 1,
    borderColor: ASTRA_MAP.dating,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { color: ASTRA_MAP.textPrimary, fontSize: 17, fontWeight: '700' },
  muted: { color: ASTRA_MAP.textMuted, fontSize: 13, textAlign: 'center', maxWidth: 280 },
  cardWrap: { padding: 16, gap: 18 },
  profileCard: {
    backgroundColor: ASTRA_MAP.surfaceSolid,
    borderRadius: ASTRA_MAP.radiusCard,
    borderWidth: 1,
    borderColor: ASTRA_MAP.borderStrong,
    overflow: 'hidden',
  },
  photoArea: { height: 280, backgroundColor: ASTRA_MAP.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  photo: { width: '100%', height: '100%' },
  initialsBox: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: ASTRA_MAP.datingBg,
    borderWidth: 2,
    borderColor: ASTRA_MAP.dating,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialsText: { color: ASTRA_MAP.textPrimary, fontSize: 32, fontWeight: '800' },
  matchPill: {
    position: 'absolute',
    top: 12,
    right: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: ASTRA_MAP.radiusPill,
    backgroundColor: 'rgba(18, 17, 26, 0.88)',
    borderWidth: 1,
    borderColor: ASTRA_MAP.match,
  },
  matchPillText: { color: ASTRA_MAP.matchText, fontSize: 12, fontWeight: '700' },
  cardBody: { padding: 16 },
  name: { color: ASTRA_MAP.textPrimary, fontSize: 20, fontWeight: '700' },
  bio: { color: ASTRA_MAP.textSecondary, fontSize: 13.5, marginTop: 6, lineHeight: 19 },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  tagPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: ASTRA_MAP.radiusPill,
    backgroundColor: ASTRA_MAP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
  },
  tagText: { color: ASTRA_MAP.textSecondary, fontSize: 12 },
  swipeBar: { flexDirection: 'row', justifyContent: 'center', gap: 22, paddingBottom: 20 },
  swipeBtn: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: ASTRA_MAP.surfaceSolid,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  passBtn: { borderColor: ASTRA_MAP.danger },
  superBtn: { borderColor: ASTRA_MAP.event },
  likeBtn: { borderColor: ASTRA_MAP.match },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', justifyContent: 'center', padding: 18 },
  modalCard: {
    backgroundColor: ASTRA_MAP.surfaceSolid,
    borderRadius: ASTRA_MAP.radiusCard,
    borderWidth: 1,
    borderColor: ASTRA_MAP.borderStrong,
    padding: 18,
  },
  modalTitle: { color: ASTRA_MAP.textPrimary, fontSize: 18, fontWeight: '700', marginBottom: 12 },
  fieldLabel: { color: ASTRA_MAP.textSecondary, fontSize: 12, fontWeight: '600', marginTop: 8, marginBottom: 4 },
  input: {
    backgroundColor: ASTRA_MAP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_MAP.borderStrong,
    borderRadius: ASTRA_MAP.radiusCard,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: ASTRA_MAP.textPrimary,
    fontSize: 14,
  },
  genderRow: { flexDirection: 'row', gap: 8 },
  genderPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
  },
  genderPillActive: { backgroundColor: ASTRA_MAP.datingBg, borderColor: ASTRA_MAP.dating },
  genderText: { color: ASTRA_MAP.textSecondary, fontSize: 13, fontWeight: '600' },
  genderTextActive: { color: ASTRA_MAP.textPrimary },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  primaryBtn: {
    height: 42,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.dating,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
    marginTop: 8,
  },
  primaryBtnText: { color: ASTRA_MAP.textPrimary, fontWeight: '700', fontSize: 13.5 },
  secondaryBtn: {
    height: 42,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_MAP.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
    marginTop: 8,
  },
  secondaryBtnText: { color: ASTRA_MAP.textPrimary, fontWeight: '600', fontSize: 13.5 },
});
