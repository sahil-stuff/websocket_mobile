import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, SafeAreaView, Platform, StatusBar } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons, Feather, Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

export default function HubScreen() {
  const router = useRouter();

  const SERVICES = [
    { id: 'voice', icon: 'mic', label: 'Voice Rooms', color: '#22c55e', bg: 'rgba(34,197,94,0.15)', route: '/(tabs)/voice' },
    { id: 'communities', icon: 'diversity-3', label: 'Communities', color: '#6366f1', bg: 'rgba(99,102,241,0.15)', route: '/(tabs)/communities' },
    { id: 'dating', icon: 'favorite', label: 'Dating', color: '#ec4899', bg: 'rgba(236,72,153,0.15)', route: '/(tabs)/dating' },
    { id: 'vlogging', icon: 'movie', label: 'Vlogs', color: '#f43f5e', bg: 'rgba(244,63,94,0.15)', route: '/(tabs)/vlogging' },
    { id: 'events', icon: 'event', label: 'Events', color: '#f59e0b', bg: 'rgba(245,158,11,0.15)', route: '/(tabs)/events' },
    { id: 'business', icon: 'storefront', label: 'Business', color: '#0ea5e9', bg: 'rgba(14,165,233,0.15)', route: '/(tabs)/business' },
  ];

  return (
    <SafeAreaView style={s.root}>
      <View style={s.header}>
        <Text style={s.headerTitle}>Discover</Text>
        <TouchableOpacity style={s.iconBtn}>
          <Feather name="search" size={20} color="#94a3b8" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        
        {/* Featured Meetings Banner */}
        <TouchableOpacity style={s.featuredBanner} onPress={() => router.push('/(tabs)/meetings' as any)}>
          <LinearGradient
            colors={['#1e3a8a', '#3b82f6']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={s.featuredGradient}
          >
            <View style={s.featuredContent}>
              <View>
                <Text style={s.featuredTitle}>Video Meetings</Text>
                <Text style={s.featuredSubtitle}>Connect instantly with HD video and whiteboard.</Text>
              </View>
              <View style={s.featuredIconBox}>
                <MaterialIcons name="videocam" size={32} color="#fff" />
              </View>
            </View>
            <View style={s.featuredActions}>
              <View style={s.primaryBtn}>
                <Text style={s.primaryBtnText}>Start Meeting</Text>
              </View>
              <View style={s.secondaryBtn}>
                <Text style={s.secondaryBtnText}>Join with Code</Text>
              </View>
            </View>
          </LinearGradient>
        </TouchableOpacity>

        {/* Services Grid */}
        <Text style={s.sectionTitle}>More Services</Text>
        <View style={s.grid}>
          {SERVICES.map((svc) => (
            <TouchableOpacity 
              key={svc.id} 
              style={s.gridCard}
              onPress={() => router.push(svc.route as any)}
            >
              <View style={[s.iconWrapper, { backgroundColor: svc.bg }]}>
                <MaterialIcons name={svc.icon as any} size={28} color={svc.color} />
              </View>
              <Text style={s.cardLabel}>{svc.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Suggestion / AI Banner */}
        <TouchableOpacity style={s.aiBanner}>
          <LinearGradient
            colors={['rgba(168,85,247,0.15)', 'rgba(168,85,247,0.05)']}
            style={s.aiGradient}
          >
            <MaterialIcons name="auto-awesome" size={24} color="#a855f7" />
            <View style={s.aiTextContent}>
              <Text style={s.aiTitle}>Find New Friends</Text>
              <Text style={s.aiSubtitle}>Based on your interests in React Native and WebSockets.</Text>
            </View>
            <Feather name="chevron-right" size={20} color="#a855f7" />
          </LinearGradient>
        </TouchableOpacity>
        
        <View style={{ height: 100 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const GLASS = {
  backgroundColor: 'rgba(15, 23, 42, 0.75)',
  borderWidth: 1,
  borderColor: 'rgba(255, 255, 255, 0.1)',
};

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingVertical: 14,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 10 : 10,
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  headerTitle: { fontSize: 24, fontWeight: 'bold', color: '#ffffff' },
  iconBtn: { width: 40, height: 40, borderRadius: 20, ...GLASS, alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: 16, gap: 24 },
  
  featuredBanner: { borderRadius: 24, overflow: 'hidden', elevation: 8, shadowColor: '#3b82f6', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.4, shadowRadius: 16 },
  featuredGradient: { padding: 20, gap: 20 },
  featuredContent: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  featuredTitle: { fontSize: 22, fontWeight: 'bold', color: '#ffffff', marginBottom: 6 },
  featuredSubtitle: { fontSize: 13, color: 'rgba(255,255,255,0.8)', maxWidth: '80%', lineHeight: 20 },
  featuredIconBox: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  featuredActions: { flexDirection: 'row', gap: 12 },
  primaryBtn: { flex: 1, backgroundColor: '#ffffff', paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  primaryBtnText: { color: '#1e3a8a', fontWeight: 'bold', fontSize: 14 },
  secondaryBtn: { flex: 1, backgroundColor: 'rgba(255,255,255,0.2)', paddingVertical: 12, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' },
  secondaryBtnText: { color: '#ffffff', fontWeight: 'bold', fontSize: 14 },
  
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: '#ffffff', marginLeft: 4, marginBottom: -8 },
  
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  gridCard: { width: '48%', ...GLASS, borderRadius: 20, padding: 20, alignItems: 'center', gap: 12 },
  iconWrapper: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  cardLabel: { fontSize: 14, fontWeight: '600', color: '#e2e8f0' },
  
  aiBanner: { borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(168,85,247,0.3)' },
  aiGradient: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 16 },
  aiTextContent: { flex: 1 },
  aiTitle: { fontSize: 15, fontWeight: 'bold', color: '#a855f7', marginBottom: 4 },
  aiSubtitle: { fontSize: 12, color: '#94a3b8', lineHeight: 18 },
});
