import React from 'react';
import { Tabs } from 'expo-router';
import { BlurView } from 'expo-blur';
import { StyleSheet, Platform } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useTheme } from '../../src/hooks/useTheme';
import { usePushNotifications } from '../../src/hooks/usePushNotifications';
import { useSelector } from 'react-redux';
import { RootState } from '../../src/store';

export default function TabsLayout() {
  if (typeof usePushNotifications === 'function') {
    usePushNotifications();
  }
  const { isDark, colors } = useTheme();
  const conversations = useSelector((state: RootState) => state.chat?.conversations || []);
  const totalUnreadChats = Array.isArray(conversations)
    ? conversations.reduce((sum: number, c: any) => sum + Number(c?.unreadCount || 0), 0)
    : 0;

  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#0d59f2',
        tabBarInactiveTintColor: colors.textMuted,
        tabBarBackground: () => (
          <BlurView 
            intensity={40} 
            tint={isDark ? "dark" : "light"} 
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
        ),
        tabBarStyle: {
          backgroundColor: Platform.OS === 'ios' ? 'transparent' : (isDark ? 'rgba(9, 13, 22, 0.95)' : 'rgba(255, 255, 255, 0.95)'),
          borderTopColor: colors.cardBorder,
          borderTopWidth: 1,
          elevation: 0,
          height: 60,
          paddingBottom: 8,
          paddingTop: 6,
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
          tabBarBadge: totalUnreadChats > 0 ? totalUnreadChats : undefined,
          tabBarIcon: ({ color }) => <MaterialIcons name="chat-bubble-outline" size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="communities/index"
        options={{
          title: 'Communities',
          tabBarIcon: ({ color }) => <MaterialIcons name="groups" size={24} color={color} />,
        }}
      />
      {/* Location Hub is the PRIMARY parent hub containing Dating, Events, Geofences, Business sub-services */}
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
      <Tabs.Screen name="social/index" options={{ href: null }} />
      <Tabs.Screen name="dating" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="vlogging/index" options={{ href: null }} />
      <Tabs.Screen name="meetings/index" options={{ href: null }} />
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

      {/* Suppress auto-discovered routes that must not appear in the tab bar */}
      <Tabs.Screen name="bookmarks/index" options={{ href: null }} />
      <Tabs.Screen name="hub/index" options={{ href: null }} />
      <Tabs.Screen name="chats/groups/index" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="chats/groups/[id]" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="chats/groups/settings/[id]" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="chats/groups/call/[id]" options={{ href: null, tabBarStyle: { display: 'none' } }} />
    </Tabs>
  );
}
