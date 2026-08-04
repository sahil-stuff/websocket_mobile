import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Stack, useRouter, usePathname } from 'expo-router';

export default function LocationLayout() {
  const router = useRouter();
  const pathname = usePathname();

  const subTabs = [
    { name: 'Map Engine', path: '/(tabs)/location', icon: '📍' },
    { name: 'Dating', path: '/(tabs)/location/dating', icon: '💕' },
    { name: 'Events', path: '/(tabs)/location/events', icon: '🎉' },
    { name: 'Geofences', path: '/(tabs)/location/geofences', icon: '🏢' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: '#090d16' }}>
      {/* Sub-Header Navigation Bar for Location Hub */}
      <View
        style={{
          flexDirection: 'row',
          backgroundColor: 'rgba(15, 23, 42, 0.9)',
          paddingTop: 48,
          paddingBottom: 12,
          paddingHorizontal: 12,
          borderBottomWidth: 1,
          borderBottomColor: 'rgba(255, 255, 255, 0.1)',
          gap: 8,
        }}
      >
        {subTabs.map((tab) => {
          const isActive = pathname === tab.path || (tab.path === '/(tabs)/location' && pathname === '/location');
          return (
            <TouchableOpacity
              key={tab.path}
              onPress={() => router.push(tab.path as any)}
              style={{
                flex: 1,
                paddingVertical: 8,
                borderRadius: 10,
                alignItems: 'center',
                backgroundColor: isActive ? '#0d59f2' : 'rgba(255, 255, 255, 0.06)',
              }}
            >
              <Text style={{ fontSize: 14 }}>{tab.icon}</Text>
              <Text style={{ fontSize: 10, color: '#ffffff', fontWeight: isActive ? 'bold' : 'normal', marginTop: 2 }}>
                {tab.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="dating" />
        <Stack.Screen name="events" />
        <Stack.Screen name="geofences" />
      </Stack>
    </View>
  );
}
