import React from 'react';
import { Stack } from 'expo-router';

export default function DatingLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="discover" />
      <Stack.Screen name="matches" />
      <Stack.Screen name="preferences" />
    </Stack>
  );
}