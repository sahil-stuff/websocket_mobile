import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export default function PollsScreen() {
  return (
    <View style={styles.container}>
      <Text>Polls Placeholder</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
