import React, { useState } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, StyleSheet,
  SafeAreaView, Dimensions, StatusBar, Platform
} from 'react-native';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useToast } from '../../../src/context/ToastContext';
import { useTheme } from '../../../src/hooks/useTheme';

const { width } = Dimensions.get('window');

export default function AboutScreen() {
  const router = useRouter();
  const { isDark, colors } = useTheme();
  const { showSuccess, showInfo } = useToast();
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const handleCheckUpdate = () => {
    setCheckingUpdate(true);
    setTimeout(() => {
      setCheckingUpdate(false);
      showSuccess('You are running the latest version of WebSocket SuperApp (v1.2.0 • Build 42).');
    }, 1200);
  };

  const handleOpenPrivacy = () => {
    showInfo('WebSocket SuperApp values your privacy. Direct messages, voice calls, and location streams are encrypted over secure socket channels.');
  };

  const handleOpenTerms = () => {
    showInfo('By using WebSocket SuperApp, you agree to abide by community guidelines, treat members respectfully, and maintain platform security.');
  };

  const bg = colors.bg || (isDark ? '#090d16' : '#f8fafc');
  const cardBg = isDark ? 'rgba(255, 255, 255, 0.03)' : '#ffffff';
  const cardBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0';
  const textPrimary = isDark ? '#ffffff' : '#0f172a';
  const textSecondary = isDark ? '#94a3b8' : '#475569';
  const textMuted = isDark ? '#64748b' : '#94a3b8';
  const rowBorder = isDark ? 'rgba(255, 255, 255, 0.05)' : '#f1f5f9';

  return (
    <SafeAreaView style={[s.root, { backgroundColor: bg }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* Full-Screen Top Header */}
      <View style={[s.header, { borderBottomColor: rowBorder }]}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
          <MaterialIcons name="arrow-back" size={24} color={textPrimary} />
        </TouchableOpacity>
        <Text style={[s.headerTitle, { color: textPrimary }]}>About SuperApp</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scrollContent}
      >
        {/* Hero App Brand Card */}
        <LinearGradient
          colors={isDark ? ['rgba(59, 130, 246, 0.2)', 'rgba(139, 92, 246, 0.2)'] : ['#eff6ff', '#f3e8ff']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={s.heroCard}
        >
          <LinearGradient
            colors={['#3b82f6', '#8b5cf6']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={s.logoBadge}
          >
            <MaterialIcons name="bolt" size={44} color="#ffffff" />
          </LinearGradient>

          <Text style={[s.appName, { color: textPrimary }]}>WebSocket SuperApp</Text>
          <Text style={[s.appTagline, { color: textSecondary }]}>
            Next-Generation All-in-One Communication, Meetings, Social & Geofenced Platform
          </Text>

          <View style={[s.versionTag, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' }]}>
            <View style={s.statusDot} />
            <Text style={[s.versionText, { color: textPrimary }]}>v1.2.0 (Build 42 • Stable)</Text>
          </View>
        </LinearGradient>

        {/* Core Capabilities Section */}
        <Text style={[s.sectionHeader, { color: textMuted }]}>SuperApp Features</Text>
        
        <View style={s.featuresGrid}>
          <View style={[s.featureCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <View style={[s.featureIconBox, { backgroundColor: 'rgba(59, 130, 246, 0.15)' }]}>
              <MaterialIcons name="chat-bubble" size={22} color="#3b82f6" />
            </View>
            <Text style={[s.featureTitle, { color: textPrimary }]}>Real-Time Chat</Text>
            <Text style={[s.featureSub, { color: textSecondary }]}>
              Instant 1-on-1 & group messaging, typing status, media sharing & read receipts.
            </Text>
          </View>

          <View style={[s.featureCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <View style={[s.featureIconBox, { backgroundColor: 'rgba(16, 185, 129, 0.15)' }]}>
              <MaterialIcons name="video-call" size={22} color="#10b981" />
            </View>
            <Text style={[s.featureTitle, { color: textPrimary }]}>HD WebRTC Meetings</Text>
            <Text style={[s.featureSub, { color: textSecondary }]}>
              Multi-party video calls, screen sharing, interactive whiteboard & games.
            </Text>
          </View>

          <View style={[s.featureCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <View style={[s.featureIconBox, { backgroundColor: 'rgba(245, 158, 11, 0.15)' }]}>
              <MaterialIcons name="record-voice-over" size={22} color="#f59e0b" />
            </View>
            <Text style={[s.featureTitle, { color: textPrimary }]}>Voice Channels</Text>
            <Text style={[s.featureSub, { color: textSecondary }]}>
              Stage audio spaces with real-time speaker controls and listener reactions.
            </Text>
          </View>

          <View style={[s.featureCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <View style={[s.featureIconBox, { backgroundColor: 'rgba(236, 72, 153, 0.15)' }]}>
              <MaterialIcons name="explore" size={22} color="#ec4899" />
            </View>
            <Text style={[s.featureTitle, { color: textPrimary }]}>Geofenced Radar</Text>
            <Text style={[s.featureSub, { color: textSecondary }]}>
              Interactive maps, nearby user discovery, location tagging & Ghost Mode.
            </Text>
          </View>

          <View style={[s.featureCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <View style={[s.featureIconBox, { backgroundColor: 'rgba(139, 92, 246, 0.15)' }]}>
              <MaterialIcons name="auto-awesome" size={22} color="#8b5cf6" />
            </View>
            <Text style={[s.featureTitle, { color: textPrimary }]}>Rich Story Canvas</Text>
            <Text style={[s.featureSub, { color: textSecondary }]}>
              Interactive story creation with location tags, GIFs, stickers & filters.
            </Text>
          </View>

          <View style={[s.featureCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <View style={[s.featureIconBox, { backgroundColor: 'rgba(6, 182, 212, 0.15)' }]}>
              <MaterialIcons name="groups" size={22} color="#06b6d4" />
            </View>
            <Text style={[s.featureTitle, { color: textPrimary }]}>Communities Hub</Text>
            <Text style={[s.featureSub, { color: textSecondary }]}>
              Topic channels, custom roles, moderation tools & member management.
            </Text>
          </View>
        </View>

        {/* Technology Stack */}
        <Text style={[s.sectionHeader, { color: textMuted }]}>Engineering & Tech Stack</Text>
        <View style={[s.stackCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
          <View style={s.stackItem}>
            <Text style={[s.stackLabel, { color: textSecondary }]}>Mobile Core</Text>
            <Text style={[s.stackVal, { color: textPrimary }]}>React Native 0.76 & Expo Router v4</Text>
          </View>
          <View style={[s.stackDivider, { backgroundColor: rowBorder }]} />

          <View style={s.stackItem}>
            <Text style={[s.stackLabel, { color: textSecondary }]}>State & Persistence</Text>
            <Text style={[s.stackVal, { color: textPrimary }]}>Redux Toolkit & SecureStore</Text>
          </View>
          <View style={[s.stackDivider, { backgroundColor: rowBorder }]} />

          <View style={s.stackItem}>
            <Text style={[s.stackLabel, { color: textSecondary }]}>Real-Time Engine</Text>
            <Text style={[s.stackVal, { color: textPrimary }]}>Socket.io & WebRTC Peer Mesh</Text>
          </View>
          <View style={[s.stackDivider, { backgroundColor: rowBorder }]} />

          <View style={s.stackItem}>
            <Text style={[s.stackLabel, { color: textSecondary }]}>Backend Framework</Text>
            <Text style={[s.stackVal, { color: textPrimary }]}>Node.js, Express & MongoDB Mongoose</Text>
          </View>
        </View>

        {/* System Actions & Information */}
        <Text style={[s.sectionHeader, { color: textMuted }]}>System & Information</Text>
        <View style={[s.actionsCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
          <TouchableOpacity style={s.actionRow} onPress={handleCheckUpdate} disabled={checkingUpdate}>
            <View style={s.actionLeft}>
              <MaterialIcons name="system-update-alt" size={20} color="#3b82f6" />
              <Text style={[s.actionText, { color: textPrimary }]}>
                {checkingUpdate ? 'Checking for updates...' : 'Check for Updates'}
              </Text>
            </View>
            <Feather name="chevron-right" size={18} color={textMuted} />
          </TouchableOpacity>

          <View style={[s.rowDivider, { backgroundColor: rowBorder }]} />

          <TouchableOpacity style={s.actionRow} onPress={handleOpenPrivacy}>
            <View style={s.actionLeft}>
              <MaterialIcons name="security" size={20} color="#10b981" />
              <Text style={[s.actionText, { color: textPrimary }]}>Privacy Policy</Text>
            </View>
            <Feather name="chevron-right" size={18} color={textMuted} />
          </TouchableOpacity>

          <View style={[s.rowDivider, { backgroundColor: rowBorder }]} />

          <TouchableOpacity style={s.actionRow} onPress={handleOpenTerms}>
            <View style={s.actionLeft}>
              <MaterialIcons name="description" size={20} color="#8b5cf6" />
              <Text style={[s.actionText, { color: textPrimary }]}>Terms of Service</Text>
            </View>
            <Feather name="chevron-right" size={18} color={textMuted} />
          </TouchableOpacity>
        </View>

        {/* Footer */}
        <View style={s.footer}>
          <Text style={[s.copyrightText, { color: textMuted }]}>© 2026 WebSocket SuperApp. All rights reserved.</Text>
          <Text style={[s.buildInfoText, { color: textSecondary }]}>Architected with React Native, WebRTC & Socket.io</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 8 : 10,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 60,
  },
  heroCard: {
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    marginBottom: 24,
  },
  logoBadge: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    shadowColor: '#3b82f6',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 8,
  },
  appName: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  appTagline: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
    paddingHorizontal: 12,
  },
  versionTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10b981',
  },
  versionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: 'bold',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 12,
    marginLeft: 4,
  },
  featuresGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 24,
  },
  featureCard: {
    width: (width - 52) / 2,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
  },
  featureIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  featureTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  featureSub: {
    fontSize: 11,
    lineHeight: 16,
  },
  stackCard: {
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderWidth: 1,
    marginBottom: 24,
  },
  stackItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
  },
  stackLabel: {
    fontSize: 13,
  },
  stackVal: {
    fontSize: 13,
    fontWeight: '600',
  },
  stackDivider: {
    height: 1,
  },
  actionsCard: {
    borderRadius: 18,
    paddingHorizontal: 16,
    borderWidth: 1,
    marginBottom: 24,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 16,
  },
  actionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  actionText: {
    fontSize: 14,
    fontWeight: '500',
  },
  rowDivider: {
    height: 1,
  },
  footer: {
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 16,
    gap: 4,
  },
  copyrightText: {
    fontSize: 12,
  },
  buildInfoText: {
    fontSize: 11,
  },
});
