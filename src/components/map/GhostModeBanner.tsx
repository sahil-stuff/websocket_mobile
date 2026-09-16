import React, { useState } from 'react';
import { View, Text, Switch, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { locationApi } from '../../services/locationApi';
import { useToast } from '../../context/ToastContext';

export function GhostModeBanner() {
  const [ghostMode, setGhostMode] = useState(false);
  const { showInfo, showError } = useToast();

  const toggleGhostMode = async (value: boolean) => {
    try {
      setGhostMode(value);
      await locationApi.updatePrivacy({ ghostMode: value, fuzzyLocation: value, fuzzyRadius: 1000 });
      if (value) {
        showInfo('Ghost Mode Enabled: Your exact location is now hidden. Dating profiles will show a ±1km blurred coordinate.');
      }
    } catch (err) {
      setGhostMode(!value);
      showError('Failed to update privacy settings.');
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.left}>
        <MaterialIcons name="security" size={20} color={ghostMode ? '#22c55e' : '#94a3b8'} />
        <View style={styles.textContainer}>
          <Text style={styles.title}>Ghost Mode</Text>
          <Text style={styles.subtitle}>Hide exact location</Text>
        </View>
      </View>
      <Switch 
        value={ghostMode} 
        onValueChange={toggleGhostMode} 
        trackColor={{ false: '#334155', true: '#16a34a' }}
        thumbColor="#fff"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    borderRadius: 16,
    padding: 12,
    marginHorizontal: 16,
    marginTop: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    zIndex: 50,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  textContainer: {
    flexDirection: 'column',
  },
  title: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  subtitle: {
    color: '#94a3b8',
    fontSize: 12,
  },
});
