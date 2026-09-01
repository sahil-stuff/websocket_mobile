import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

interface SynergyBadgeProps {
  score: number;
}

export default function SynergyBadge({ score }: SynergyBadgeProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.icon}>🔥</Text>
      <Text style={styles.score}>{score}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 152, 0, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    marginLeft: 8,
  },
  icon: {
    fontSize: 14,
    marginRight: 4,
  },
  score: {
    color: '#ff9800',
    fontSize: 12,
    fontWeight: 'bold',
  },
});
