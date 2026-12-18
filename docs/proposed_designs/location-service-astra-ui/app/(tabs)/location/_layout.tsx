import React from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { Stack, useRouter, usePathname } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ASTRA_MAP } from '../../../src/theme/astraMapTokens';

const SUB_TABS = [
  { name: 'Alive Map', path: '/(tabs)/location', icon: 'map', accent: ASTRA_MAP.event },
  { name: 'Events', path: '/(tabs)/location/events', icon: 'event', accent: ASTRA_MAP.event },
  { name: 'Dating', path: '/(tabs)/location/dating', icon: 'favorite', accent: ASTRA_MAP.dating },
  { name: 'Deals', path: '/(tabs)/location/business', icon: 'local-offer', accent: ASTRA_MAP.deal },
  { name: 'Geofences', path: '/(tabs)/location/geofences', icon: 'radar', accent: ASTRA_MAP.datingText },
  { name: 'History', path: '/(tabs)/location/history', icon: 'history', accent: ASTRA_MAP.textSecondary },
  { name: 'Privacy', path: '/(tabs)/location/privacy', icon: 'shield', accent: ASTRA_MAP.active },
] as const;

export default function LocationLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();

  const isTabActive = (tabPath: string) => {
    if (tabPath === '/(tabs)/location') {
      return pathname === '/location' || pathname === '/(tabs)/location' || pathname === '/location/';
    }
    const slug = tabPath.split('/').pop() || '';
    return pathname.endsWith(`/${slug}`);
  };

  return (
    <View style={s.root}>
      <View style={[s.navBar, { paddingTop: Math.max(insets.top, 12) + 6 }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.navContent}
        >
          {SUB_TABS.map((tab) => {
            const active = isTabActive(tab.path);
            return (
              <TouchableOpacity
                key={tab.path}
                onPress={() => router.replace(tab.path as any)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[
                  s.pill,
                  active && {
                    backgroundColor: ASTRA_MAP.surfaceRaised,
                    borderColor: tab.accent,
                  },
                ]}
              >
                <MaterialIcons
                  name={tab.icon as any}
                  size={15}
                  color={active ? tab.accent : ASTRA_MAP.textMuted}
                />
                <Text style={[s.pillText, active && { color: ASTRA_MAP.textPrimary, fontWeight: '700' }]}>
                  {tab.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: ASTRA_MAP.canvas } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="events" />
        <Stack.Screen name="dating" />
        <Stack.Screen name="geofences" />
        <Stack.Screen name="business" />
        <Stack.Screen name="history" />
        <Stack.Screen name="privacy" />
      </Stack>
    </View>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: ASTRA_MAP.canvas,
  },
  navBar: {
    backgroundColor: ASTRA_MAP.surfaceSolid,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: ASTRA_MAP.border,
    zIndex: 40,
  },
  navContent: {
    paddingHorizontal: 12,
    gap: 8,
    alignItems: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: ASTRA_MAP.radiusPill,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
  },
  pillText: {
    fontSize: 12,
    color: ASTRA_MAP.textSecondary,
    fontWeight: '500',
  },
});
