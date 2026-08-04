import React from 'react';
import { Tabs } from 'expo-router';
import { View, Text } from 'react-native';
import { usePushNotifications } from '../../src/hooks/usePushNotifications';

import { MaterialIcons } from '@expo/vector-icons';

export default function TabsLayout() {
  usePushNotifications();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#3b82f6',
        tabBarInactiveTintColor: '#64748b',
        tabBarStyle: {
          backgroundColor: 'rgba(15, 23, 42, 0.98)',
          borderTopColor: 'rgba(255, 255, 255, 0.1)',
          borderTopWidth: 1,
          height: 60,
          paddingBottom: 8,
          paddingTop: 6,
        },
      }}
    >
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
        name="location"
        options={{
          title: 'Location',
          tabBarIcon: ({ color }) => <MaterialIcons name="explore" size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="communities/index"
        options={{
          title: 'Communities',
          tabBarIcon: ({ color }) => <MaterialIcons name="groups" size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="settings/index"
        options={{
          title: 'Settings',
          tabBarIcon: ({ color }) => <MaterialIcons name="settings" size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="meetings/index"
        options={{ href: null }}
      />
      <Tabs.Screen
        name="dating/index"
        options={{ href: null }}
      />
      <Tabs.Screen
        name="voice/index"
        options={{ href: null }}
      />
      <Tabs.Screen
        name="business/index"
        options={{ href: null }}
      />
      <Tabs.Screen
        name="events/index"
        options={{ href: null }}
      />
      <Tabs.Screen
        name="vlogging/index"
        options={{
          title: 'Create',
          tabBarIcon: ({ color }) => <MaterialIcons name="add-circle-outline" size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="profile/[id]"
        options={{ href: null }}
      />
    </Tabs>
  );
}
