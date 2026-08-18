import React from 'react';
import { Tabs } from 'expo-router';
import { BlurView } from 'expo-blur';
import { StyleSheet, Platform } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { usePushNotifications } from '../../src/hooks/usePushNotifications';

export default function TabsLayout() {
  usePushNotifications();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#0d59f2',
        tabBarInactiveTintColor: '#64748b',
        tabBarBackground: () => (
          <BlurView 
            intensity={40} 
            tint="dark" 
            style={StyleSheet.absoluteFill} 
          />
        ),
        tabBarStyle: {
          backgroundColor: Platform.OS === 'ios' ? 'transparent' : 'rgba(9, 13, 22, 0.9)', // Android fallback for glassmorphism
          borderTopColor: 'rgba(255, 255, 255, 0.1)',
          borderTopWidth: 1,
          elevation: 0,
          height: 60,
          paddingBottom: 8,
          paddingTop: 6,
          position: 'absolute', // Required for BlurView overlay effect
        },
      }}
    >
      {/* --- VISIBLE TABS (MAX 5) --- */}
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => <MaterialIcons name="home" size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="chats/index"
        options={{
          title: 'Chats',
          tabBarIcon: ({ color }) => <MaterialIcons name="chat-bubble-outline" size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="social/index"
        options={{
          title: 'Social',
          tabBarIcon: ({ color }) => <MaterialIcons name="dynamic-feed" size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="location"
        options={{
          title: 'Location',
          tabBarIcon: ({ color }) => <MaterialIcons name="explore" size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="profile/index"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color }) => <MaterialIcons name="person" size={24} color={color} />,
        }}
      />
      <Tabs.Screen name="profile/[id]" options={{ href: null, tabBarStyle: { display: 'none' } }} />

      {/* --- HIDDEN TABS --- */}
      <Tabs.Screen name="communities/index" options={{ href: null }} />
      <Tabs.Screen name="settings/index" options={{ href: null }} />
      <Tabs.Screen name="vlogging/index" options={{ href: null }} />
      <Tabs.Screen name="meetings/index" options={{ href: null }} />
      <Tabs.Screen name="dating/index" options={{ href: null }} />
      <Tabs.Screen name="voice/index" options={{ href: null }} />
      <Tabs.Screen name="business/index" options={{ href: null }} />
      <Tabs.Screen name="events/index" options={{ href: null }} />
      <Tabs.Screen name="friends/index" options={{ href: null }} />
      <Tabs.Screen name="notifications" options={{ href: null }} />
      
      {/* Hide Tab Bar completely on nested screens to prevent overlap */}
      <Tabs.Screen 
        name="chats/[chatId]" 
        options={{ 
          href: null,
          tabBarStyle: { display: 'none' }
        }} 
      />
      <Tabs.Screen name="communities/[id]" options={{ href: null, tabBarStyle: { display: 'none' } }} />
    </Tabs>
  );
}
