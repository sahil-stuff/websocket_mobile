import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Stack, useRouter, usePathname } from 'expo-router';
import { ScrollView } from 'react-native';

export default function LocationLayout() {
  const router = useRouter();
  const pathname = usePathname();

  const subTabs = [
    { name: 'Map Engine', path: '/(tabs)/location', icon: '📍' },
    { name: 'Events', path: '/(tabs)/location/events', icon: '🎉' },
    { name: 'Dating', path: '/(tabs)/location/dating', icon: '💕' },
    { name: 'Geofences', path: '/(tabs)/location/geofences', icon: '🏢' },
    { name: 'Business', path: '/(tabs)/location/business', icon: '🏪' },
    { name: 'Privacy', path: '/(tabs)/location/privacy', icon: '👻' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: '#090d16' }}>
      {/* Sub-Header Navigation Bar for Location Hub */}
      <View
        style={{
          backgroundColor: 'rgba(15, 23, 42, 0.9)',
          paddingTop: 48,
          paddingBottom: 12,
          paddingHorizontal: 12,
          borderBottomWidth: 1,
          borderBottomColor: 'rgba(255, 255, 255, 0.1)',
        }}
      >
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {subTabs.map((tab) => {
            const isActive = pathname === tab.path;
            return (
              <TouchableOpacity
                key={tab.path}
                onPress={() => router.push(tab.path as any)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 8,
                  paddingHorizontal: 14,
                  borderRadius: 10,
                  gap: 6,
                  backgroundColor: isActive ? '#0d59f2' : 'rgba(255, 255, 255, 0.06)',
                }}
              >
                <Text style={{ fontSize: 14 }}>{tab.icon}</Text>
                <Text style={{ fontSize: 11, color: '#ffffff', fontWeight: isActive ? 'bold' : 'normal' }}>
                  {tab.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" href="/(tabs)/location" />
        <Stack.Screen name="events" href="/(tabs)/location/events" />
        <Stack.Screen name="dating" href="/(tabs)/location/dating" />
        <Stack.Screen name="geofences" href="/(tabs)/location/geofences" />
        <Stack.Screen name="business" href="/(tabs)/location/business" />
        <Stack.Screen name="privacy" href="/(tabs)/location/privacy" />
      </Stack>
    </View>
  );
}
