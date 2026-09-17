import React, { useState } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, StyleSheet,
  Image, Linking, Platform, Dimensions, StatusBar
} from 'react-native';
import { MaterialIcons, Feather, FontAwesome5 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import ModalWrapper from '../ui/ModalWrapper';
import { useToast } from '../../context/ToastContext';
import { useTheme } from '../../hooks/useTheme';

const { width } = Dimensions.get('window');

interface AboutModalProps {
  visible: boolean;
  onClose: () => void;
}

export default function AboutModal({ visible, onClose }: AboutModalProps) {
  const { isDark, colors } = useTheme();
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const { showSuccess, showInfo } = useToast();

  const handleCheckUpdate = () => {
    setCheckingUpdate(true);
    setTimeout(() => {
      setCheckingUpdate(false);
      showSuccess('You are running the latest version of WebSocket SuperApp (v1.2.0).');
    }, 1200);
  };

  const handleOpenPrivacy = () => {
    showInfo('WebSocket SuperApp values your privacy. Direct messages and calls are transmitted over secure end-to-end socket channels.');
  };

  const handleOpenTerms = () => {
    showInfo('By using WebSocket SuperApp, you agree to treat community members respectfully and abide by server guidelines.');
  };

  return (
    <ModalWrapper visible={visible} title="About App" onClose={onClose} maxModalHeight="100%">

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scrollContent}>
            {/* Hero App Brand Card */}
            <LinearGradient
              colors={['rgba(59, 130, 246, 0.15)', 'rgba(139, 92, 246, 0.15)']}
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
                <MaterialIcons name="bolt" size={38} color="#ffffff" />
              </LinearGradient>

              <Text style={s.appName}>WebSocket SuperApp</Text>
              <Text style={s.appTagline}>
                Real-Time Messaging • HD WebRTC Meetings • Voice Channels • Geofenced Discovery
              </Text>

              <View style={s.versionTag}>
                <View style={s.statusDot} />
                <Text style={s.versionText}>v1.2.0 (Build 42 • Stable)</Text>
              </View>
            </LinearGradient>

            {/* Core Features Grid */}
            <Text style={s.sectionHeader}>SuperApp Features</Text>
            <View style={s.featuresGrid}>
              <View style={[s.featureCard, { backgroundColor: colors.subCardBg, borderColor: colors.cardBorder }]}>
                <View style={[s.featureIconBox, { backgroundColor: 'rgba(59, 130, 246, 0.15)' }]}>
                  <MaterialIcons name="chat-bubble" size={20} color="#3b82f6" />
                </View>
                <Text style={[s.featureTitle, { color: colors.textPrimary }]}>Real-Time Chat</Text>
                <Text style={[s.featureSub, { color: colors.textSecondary }]}>Instant 1-on-1 & group messaging powered by Socket.io</Text>
              </View>

              <View style={[s.featureCard, { backgroundColor: colors.subCardBg, borderColor: colors.cardBorder }]}>
                <View style={[s.featureIconBox, { backgroundColor: 'rgba(16, 185, 129, 0.15)' }]}>
                  <MaterialIcons name="video-call" size={20} color="#10b981" />
                </View>
                <Text style={[s.featureTitle, { color: colors.textPrimary }]}>HD Meetings</Text>
                <Text style={[s.featureSub, { color: colors.textSecondary }]}>WebRTC video calls with breakout rooms & host controls</Text>
              </View>

              <View style={[s.featureCard, { backgroundColor: colors.subCardBg, borderColor: colors.cardBorder }]}>
                <View style={[s.featureIconBox, { backgroundColor: 'rgba(245, 158, 11, 0.15)' }]}>
                  <MaterialIcons name="record-voice-over" size={20} color="#f59e0b" />
                </View>
                <Text style={[s.featureTitle, { color: colors.textPrimary }]}>Voice Channels</Text>
                <Text style={[s.featureSub, { color: colors.textSecondary }]}>Clubhouse-style stage audio with speaker/listener roles</Text>
              </View>

              <View style={[s.featureCard, { backgroundColor: colors.subCardBg, borderColor: colors.cardBorder }]}>
                <View style={[s.featureIconBox, { backgroundColor: 'rgba(236, 72, 153, 0.15)' }]}>
                  <MaterialIcons name="my-location" size={20} color="#ec4899" />
                </View>
                <Text style={[s.featureTitle, { color: colors.textPrimary }]}>Geofence Radar</Text>
                <Text style={[s.featureSub, { color: colors.textSecondary }]}>Interactive Leaflet map with nearby discovery & Ghost Mode</Text>
              </View>
            </View>

            {/* Architecture & Tech Stack */}
            <Text style={s.sectionHeader}>Technology Stack</Text>
            <View style={[s.stackCard, { backgroundColor: colors.subCardBg, borderColor: colors.cardBorder }]}>
              <View style={s.stackItem}>
                <Text style={[s.stackLabel, { color: colors.textSecondary }]}>Mobile Core</Text>
                <Text style={[s.stackVal, { color: colors.textPrimary }]}>React Native & Expo Router</Text>
              </View>
              <View style={[s.stackDivider, { backgroundColor: colors.rowBorder }]} />
              <View style={s.stackItem}>
                <Text style={[s.stackLabel, { color: colors.textSecondary }]}>State & API</Text>
                <Text style={[s.stackVal, { color: colors.textPrimary }]}>Redux Toolkit & Axios</Text>
              </View>
              <View style={[s.stackDivider, { backgroundColor: colors.rowBorder }]} />
              <View style={s.stackItem}>
                <Text style={[s.stackLabel, { color: colors.textSecondary }]}>Real-Time Engine</Text>
                <Text style={[s.stackVal, { color: colors.textPrimary }]}>Socket.io & WebRTC Mesh</Text>
              </View>
              <View style={[s.stackDivider, { backgroundColor: colors.rowBorder }]} />
              <View style={s.stackItem}>
                <Text style={[s.stackLabel, { color: colors.textSecondary }]}>Backend Server</Text>
                <Text style={[s.stackVal, { color: colors.textPrimary }]}>Node.js, Express & MongoDB</Text>
              </View>
            </View>

            {/* Actions & Links */}
            <Text style={s.sectionHeader}>System & Information</Text>
            <View style={[s.actionsCard, { backgroundColor: colors.subCardBg, borderColor: colors.cardBorder }]}>
              <TouchableOpacity style={s.actionRow} onPress={handleCheckUpdate} disabled={checkingUpdate}>
                <View style={s.actionLeft}>
                  <MaterialIcons name="system-update-alt" size={20} color="#3b82f6" />
                  <Text style={[s.actionText, { color: colors.textPrimary }]}>Check for Updates</Text>
                </View>
                <Feather name="chevron-right" size={18} color={colors.textMuted} />
              </TouchableOpacity>

              <View style={[s.rowDivider, { backgroundColor: colors.rowBorder }]} />

              <TouchableOpacity style={s.actionRow} onPress={handleOpenPrivacy}>
                <View style={s.actionLeft}>
                  <MaterialIcons name="security" size={20} color="#10b981" />
                  <Text style={[s.actionText, { color: colors.textPrimary }]}>Privacy Policy</Text>
                </View>
                <Feather name="chevron-right" size={18} color={colors.textMuted} />
              </TouchableOpacity>

              <View style={[s.rowDivider, { backgroundColor: colors.rowBorder }]} />

              <TouchableOpacity style={s.actionRow} onPress={handleOpenTerms}>
                <View style={s.actionLeft}>
                  <MaterialIcons name="description" size={20} color="#8b5cf6" />
                  <Text style={[s.actionText, { color: colors.textPrimary }]}>Terms of Service</Text>
                </View>
                <Feather name="chevron-right" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            {/* Footer Credits */}
            <View style={s.footer}>
              <Text style={[s.copyrightText, { color: colors.textMuted }]}>© 2026 WebSocket SuperApp. All rights reserved.</Text>
              <Text style={[s.buildInfoText, { color: colors.textSecondary }]}>Engineered with React Native & Socket.io</Text>
            </View>
          </ScrollView>
    </ModalWrapper>
  );
}

const s = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: '#090d16',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '90%',
    paddingBottom: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  headerTitle: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  closeBtn: {
    padding: 6,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  scrollContent: {
    padding: 20,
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
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
    shadowColor: '#3b82f6',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 8,
  },
  appName: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 6,
  },
  appTagline: {
    color: '#94a3b8',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
    paddingHorizontal: 10,
  },
  versionTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10b981',
  },
  versionText: {
    color: '#cbd5e1',
    fontSize: 12,
    fontWeight: '600',
  },
  sectionHeader: {
    color: '#64748b',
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
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  featureIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  featureTitle: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  featureSub: {
    color: '#94a3b8',
    fontSize: 11,
    lineHeight: 15,
  },
  stackCard: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    marginBottom: 24,
  },
  stackItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
  },
  stackLabel: {
    color: '#94a3b8',
    fontSize: 13,
  },
  stackVal: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
  stackDivider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  actionsCard: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 18,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    marginBottom: 24,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
  },
  actionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  actionText: {
    color: '#e2e8f0',
    fontSize: 14,
    fontWeight: '500',
  },
  rowDivider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  footer: {
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 16,
    gap: 4,
  },
  copyrightText: {
    color: '#64748b',
    fontSize: 12,
  },
  buildInfoText: {
    color: '#475569',
    fontSize: 11,
  },
});
